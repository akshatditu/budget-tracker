"""v2 (2027+) ledger. Logging is open only in created months. Spending in a category
with no budget that month is allowed and reported as `unplanned`."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import extract, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetCategory, BudgetYear, CategoryMonthBudget, Entry, User
from app.routers.v2_budget import v2_year
from app.schemas import V2EntryIn, V2EntryOut, V2EntryUpdate
from app.services.rollup import f
from app.services.v2_budget import created_months

router = APIRouter(prefix="/api/v2/years/{year}/entries", tags=["v2"])


def _budgeted(db: Session, by: BudgetYear) -> set[tuple[int, int]]:
    rows = db.execute(
        select(CategoryMonthBudget.category_id, CategoryMonthBudget.month).where(CategoryMonthBudget.budget_year_id == by.id)
    )
    return {(cid, m) for cid, m in rows}


def _out(e: Entry, budgeted: set[tuple[int, int]]) -> dict:
    return {
        "id": e.id, "category_id": e.category_id, "entry_date": e.entry_date, "amount": f(e.amount),
        "note": e.note, "unplanned": (e.category_id, e.entry_date.month) not in budgeted,
        "recurring": e.recurring_id is not None,
    }


def _check(db: Session, user: User, by: BudgetYear, category_id: int, entry_date) -> None:
    cat = db.get(BudgetCategory, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    if cat.archived_at is not None:
        raise HTTPException(400, f"{cat.name} is archived")
    if entry_date.year != by.year:
        raise HTTPException(400, f"The date must be in {by.year}")
    if entry_date.month not in created_months(db, by):
        raise HTTPException(409, f"Plan {entry_date:%B} first, then log spending in it")


def _own_entry(db: Session, user: User, by: BudgetYear, entry_id: int) -> Entry:
    e = db.get(Entry, entry_id)
    if e is None or e.user_id != user.id or e.budget_year_id != by.id:
        raise HTTPException(404, "Entry not found")
    return e


@router.get("", response_model=list[V2EntryOut])
def list_entries(year: int, month: int | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    q = select(Entry).where(Entry.budget_year_id == by.id)
    if month:
        q = q.where(extract("month", Entry.entry_date) == month)
    budgeted = _budgeted(db, by)
    return [_out(e, budgeted) for e in db.scalars(q.order_by(Entry.entry_date.desc(), Entry.id.desc()))]


@router.post("", response_model=V2EntryOut, status_code=201)
def create_entry(year: int, payload: V2EntryIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    _check(db, user, by, payload.category_id, payload.entry_date)
    e = Entry(user_id=user.id, budget_year_id=by.id, **payload.model_dump())
    db.add(e)
    db.commit()
    db.refresh(e)
    return _out(e, _budgeted(db, by))


@router.patch("/{entry_id}", response_model=V2EntryOut)
def update_entry(year: int, entry_id: int, payload: V2EntryUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    e = _own_entry(db, user, by, entry_id)
    data = payload.model_dump(exclude_unset=True)
    if "category_id" in data or "entry_date" in data:
        _check(db, user, by, data.get("category_id", e.category_id), data.get("entry_date", e.entry_date))
    for k, v in data.items():
        setattr(e, k, v)
    db.commit()
    db.refresh(e)
    return _out(e, _budgeted(db, by))


@router.delete("/{entry_id}", status_code=204)
def delete_entry(year: int, entry_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    db.delete(_own_entry(db, user, by, entry_id))
    db.commit()
