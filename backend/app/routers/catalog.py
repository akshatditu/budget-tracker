from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, get_year_or_404
from app.models import BudgetYearCategory, Category, Subcategory, User
from app.schemas import (
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    SubcategoryCreate,
    SubcategoryOut,
    SubcategoryUpdate,
)
from app.services.year_catalog import add_to_year, remove_subs_from_year, year_txn_count

router = APIRouter(prefix="/api", tags=["catalog"])


# ---- Categories ----
@router.get("/categories", response_model=list[CategoryOut])
def list_categories(year: int | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """All sections; with ``year``, only the ones that belong to that year."""
    stmt = select(Category).where(Category.user_id == user.id)
    if year is not None:
        stmt = stmt.where(Category.visible_in(year))
    return db.scalars(stmt.order_by(Category.sort_order, Category.id)).all()


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(payload: CategoryCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = get_year_or_404(payload.year, db, user, version=1)
    cat = Category(user_id=user.id, name=payload.name, sort_order=payload.sort_order, kind=payload.kind)
    db.add(cat)
    db.flush()
    add_to_year(db, by.id, category_ids=[cat.id])
    db.commit()
    db.refresh(cat)
    return cat


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def update_category(category_id: int, payload: CategoryUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cat = db.get(Category, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(cat, k, v)
    db.commit()
    db.refresh(cat)
    return cat


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: int, year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Remove a section (and its items) from ``year`` only; other years keep it."""
    cat = db.get(Category, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    by = get_year_or_404(year, db, user, version=1)
    sub_ids = [s.id for s in cat.subcategories]
    if n := year_txn_count(db, by.id, sub_ids):
        raise HTTPException(409, f"{cat.name} has {n} transaction(s) in {year}. Move or delete them first.")
    remove_subs_from_year(db, by.id, sub_ids)
    db.execute(delete(BudgetYearCategory).where(
        BudgetYearCategory.budget_year_id == by.id, BudgetYearCategory.category_id == cat.id
    ))
    db.commit()


# ---- Subcategories ----
@router.get("/subcategories", response_model=list[SubcategoryOut])
def list_subcategories(
    include_archived: bool = False,
    year: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Active sub-items; with ``year``, only the ones that belong to that year."""
    stmt = select(Subcategory).where(Subcategory.user_id == user.id)
    if not include_archived:
        stmt = stmt.where(Subcategory.visible_in(year) if year is not None else Subcategory.archived.is_(False))
    return db.scalars(stmt.order_by(Subcategory.sort_order, Subcategory.id)).all()


@router.post("/subcategories", response_model=SubcategoryOut, status_code=201)
def create_subcategory(payload: SubcategoryCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cat = db.get(Category, payload.category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(404, "Category not found")
    by = get_year_or_404(payload.year, db, user, version=1)
    sub = Subcategory(user_id=user.id, category_id=payload.category_id, name=payload.name, sort_order=payload.sort_order)
    db.add(sub)
    db.flush()
    add_to_year(db, by.id, subcategory_ids=[sub.id])
    db.commit()
    db.refresh(sub)
    return sub


@router.patch("/subcategories/{subcategory_id}", response_model=SubcategoryOut)
def update_subcategory(subcategory_id: int, payload: SubcategoryUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    sub = db.get(Subcategory, subcategory_id)
    if sub is None or sub.user_id != user.id:
        raise HTTPException(404, "Subcategory not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(sub, k, v)
    if payload.archived is False:
        sub.archived_from_year = None
    db.commit()
    db.refresh(sub)
    return sub


@router.delete("/subcategories/{subcategory_id}", status_code=204)
def delete_subcategory(
    subcategory_id: int,
    year: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Remove the item from ``year`` only; other years keep it with their budget and
    transactions. Refused while the year still has transactions on it."""
    sub = db.get(Subcategory, subcategory_id)
    if sub is None or sub.user_id != user.id:
        raise HTTPException(404, "Subcategory not found")
    by = get_year_or_404(year, db, user, version=1)
    if n := year_txn_count(db, by.id, [sub.id]):
        raise HTTPException(409, f"{sub.name} has {n} transaction(s) in {year}. Move or delete them first.")
    remove_subs_from_year(db, by.id, [sub.id])
    db.commit()
