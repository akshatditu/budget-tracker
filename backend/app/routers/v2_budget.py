"""v2 (2027+) budgets: the annual budget (picked categories and their amounts), creating a month from a
draft, and editing a created month's amounts."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, get_year_or_404
from app.models import BudgetCategory, BudgetMonth, BudgetYear, CategoryMonthBudget, CategoryYearBudget, User
from app.schemas import (
    V2AmountIn,
    V2AnnualAdd,
    V2InsightsOut,
    V2MonthCreate,
    V2MonthOut,
    V2YearOut,
)
from app.services.v2_budget import created_months, month_view, year_view
from app.services.v2_defaults import ensure_default_categories
from app.services.v2_insights import month_insights

router = APIRouter(prefix="/api/v2/years/{year}", tags=["v2"])
Month = Path(ge=1, le=12)


def v2_year(year: int, db: Session, user: User) -> BudgetYear:
    by = get_year_or_404(year, db, user, version=2)
    if by.version != 2:
        raise HTTPException(400, f"{year} uses the classic budget")
    ensure_default_categories(db, user)
    return by


def _own_category(db: Session, user: User, category_id: int) -> BudgetCategory:
    cat = db.get(BudgetCategory, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    return cat


@router.get("/budget", response_model=V2YearOut)
def get_year_budget(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return year_view(db, v2_year(year, db, user))


@router.put("/categories/{category_id}/annual", response_model=V2YearOut)
def set_annual(year: int, category_id: int, payload: V2AmountIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    cat = _own_category(db, user, category_id)
    row = db.scalars(select(CategoryYearBudget).where(
        CategoryYearBudget.budget_year_id == by.id, CategoryYearBudget.category_id == cat.id
    )).first()
    if payload.amount is None:
        if row:
            db.delete(row)
    elif row:
        row.amount = payload.amount
    else:
        db.add(CategoryYearBudget(user_id=user.id, budget_year_id=by.id, category_id=cat.id, amount=payload.amount))
    db.commit()
    return year_view(db, by)


@router.post("/annual", response_model=V2YearOut)
def add_to_annual(year: int, payload: V2AnnualAdd, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Add picked categories to the year's annual budget at 0, ready for amounts.
    Ones already in it are left as they are."""
    by = v2_year(year, db, user)
    have = set(db.scalars(select(CategoryYearBudget.category_id).where(CategoryYearBudget.budget_year_id == by.id)))
    for cid in dict.fromkeys(payload.category_ids):
        cat = _own_category(db, user, cid)
        if cat.archived_at is not None:
            raise HTTPException(400, f"{cat.name} is archived")
        if cat.id not in have:
            db.add(CategoryYearBudget(user_id=user.id, budget_year_id=by.id, category_id=cat.id, amount=0))
    db.commit()
    return year_view(db, by)


@router.get("/months/{month}", response_model=V2MonthOut)
def get_month(year: int, month: int = Month, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return month_view(db, v2_year(year, db, user), month)


@router.post("/months/{month}", response_model=V2MonthOut, status_code=201)
def create_month(year: int, payload: V2MonthCreate, month: int = Month, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Create a month from the user's draft. This opens the month for logging."""
    by = v2_year(year, db, user)
    if month in created_months(db, by):
        raise HTTPException(409, f"{date(year, month, 1):%B} is already created")
    ids = [r.category_id for r in payload.rows]
    if len(ids) != len(set(ids)):
        raise HTTPException(400, "Each category can appear only once")
    for r in payload.rows:
        cat = _own_category(db, user, r.category_id)
        if cat.archived_at is not None:
            raise HTTPException(400, f"{cat.name} is archived")
        db.add(CategoryMonthBudget(user_id=user.id, budget_year_id=by.id, category_id=cat.id, month=month, amount=r.amount))
    db.add(BudgetMonth(user_id=user.id, budget_year_id=by.id, month=month))
    db.commit()
    return month_view(db, by, month)


@router.put("/months/{month}/categories/{category_id}", response_model=V2MonthOut)
def set_month_amount(
    year: int, category_id: int, payload: V2AmountIn, month: int = Month,
    db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    """Set (or, with amount null, remove) one category's budget in a created month."""
    by = v2_year(year, db, user)
    if month not in created_months(db, by):
        raise HTTPException(409, f"Create {date(year, month, 1):%B} first")
    cat = _own_category(db, user, category_id)
    row = db.scalars(select(CategoryMonthBudget).where(
        CategoryMonthBudget.budget_year_id == by.id,
        CategoryMonthBudget.category_id == cat.id,
        CategoryMonthBudget.month == month,
    )).first()
    if payload.amount is None:
        if row:
            db.delete(row)
    elif row:
        row.amount = payload.amount
    else:
        db.add(CategoryMonthBudget(user_id=user.id, budget_year_id=by.id, category_id=cat.id, month=month, amount=payload.amount))
    db.commit()
    return month_view(db, by, month)


@router.get("/insights/{month}", response_model=V2InsightsOut)
def get_insights(year: int, month: int = Month, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Home's numbers for one month: safe to spend, pace, comparisons, upcoming and insights."""
    return month_insights(db, v2_year(year, db, user), month)
