"""v2 (2027+) category library: name, icon, colour, investment flag.
Categories belong to the user, not to a year; a year uses a category by budgeting it."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetCategory, CategoryMonthBudget, CategoryYearBudget, Entry, User
from app.schemas import BudgetCategoryCreate, BudgetCategoryOut, BudgetCategoryUpdate
from app.services.v2_defaults import ensure_default_categories

router = APIRouter(prefix="/api/v2/categories", tags=["v2"])


def _own(db: Session, user: User, category_id: int) -> BudgetCategory:
    cat = db.get(BudgetCategory, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    return cat


def _name_taken(db: Session, user: User, name: str, exclude_id: int | None = None) -> bool:
    q = select(BudgetCategory.id).where(
        BudgetCategory.user_id == user.id,
        func.lower(BudgetCategory.name) == name.strip().lower(),
        BudgetCategory.archived_at.is_(None),
    )
    if exclude_id is not None:
        q = q.where(BudgetCategory.id != exclude_id)
    return db.scalars(q).first() is not None


@router.get("", response_model=list[BudgetCategoryOut])
def list_categories(include_archived: bool = False, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ensure_default_categories(db, user)
    q = select(BudgetCategory).where(BudgetCategory.user_id == user.id)
    if not include_archived:
        q = q.where(BudgetCategory.archived_at.is_(None))
    return db.scalars(q.order_by(BudgetCategory.sort_order, BudgetCategory.id)).all()


@router.post("", response_model=BudgetCategoryOut, status_code=201)
def create_category(payload: BudgetCategoryCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if _name_taken(db, user, payload.name):
        raise HTTPException(409, f"You already have a category called {payload.name.strip()}")
    next_order = db.scalar(select(func.coalesce(func.max(BudgetCategory.sort_order), -1)).where(BudgetCategory.user_id == user.id)) + 1
    cat = BudgetCategory(user_id=user.id, sort_order=next_order, **{**payload.model_dump(), "name": payload.name.strip()})
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@router.patch("/{category_id}", response_model=BudgetCategoryOut)
def update_category(category_id: int, payload: BudgetCategoryUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cat = _own(db, user, category_id)
    data = payload.model_dump(exclude_unset=True)
    if "name" in data:
        data["name"] = data["name"].strip()
        if _name_taken(db, user, data["name"], exclude_id=cat.id):
            raise HTTPException(409, f"You already have a category called {data['name']}")
    if "archived" in data:
        cat.archived_at = datetime.now(timezone.utc) if data.pop("archived") else None
    for k, v in data.items():
        setattr(cat, k, v)
    db.commit()
    db.refresh(cat)
    return cat


@router.delete("/{category_id}", status_code=204)
def delete_category(category_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Deletes an unused category. One with entries or budgets is archived instead, so
    past months keep their history."""
    cat = _own(db, user, category_id)
    used = db.scalar(select(
        exists().where(Entry.category_id == cat.id)
        | exists().where(CategoryMonthBudget.category_id == cat.id)
        | exists().where(CategoryYearBudget.category_id == cat.id)
    ))
    if used:
        cat.archived_at = datetime.now(timezone.utc)
    else:
        db.delete(cat)
    db.commit()
