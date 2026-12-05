"""Which sections and sub-items belong to which budget year.

Sections (Category) and sub-items (Subcategory) are shared rows so a 2026 item and its
2027 carry-over are the same thing in reports, but each year only shows the ones linked
through BudgetYearCategory / BudgetYearSubcategory. Everything that adds structure to a
year goes through ``add_to_year`` so a sub-item always brings its section along.
"""
from collections.abc import Iterable

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import (
    AnnualBudget,
    BudgetYearCategory,
    BudgetYearSubcategory,
    MonthlyBudget,
    Subcategory,
    Transaction,
)


def add_to_year(
    db: Session,
    year_id: int,
    *,
    category_ids: Iterable[int] = (),
    subcategory_ids: Iterable[int] = (),
) -> None:
    """Link sections and sub-items to a year (idempotent). Sub-items also link their section.
    Flushes but does not commit."""
    sub_ids = set(subcategory_ids)
    cat_ids = set(category_ids)
    if sub_ids:
        cat_ids |= set(db.scalars(select(Subcategory.category_id).where(Subcategory.id.in_(sub_ids))))
        have = set(db.scalars(
            select(BudgetYearSubcategory.subcategory_id).where(BudgetYearSubcategory.budget_year_id == year_id)
        ))
        db.add_all(BudgetYearSubcategory(budget_year_id=year_id, subcategory_id=s) for s in sub_ids - have)
    if cat_ids:
        have = set(db.scalars(
            select(BudgetYearCategory.category_id).where(BudgetYearCategory.budget_year_id == year_id)
        ))
        db.add_all(BudgetYearCategory(budget_year_id=year_id, category_id=c) for c in cat_ids - have)
    db.flush()


def year_txn_count(db: Session, year_id: int, sub_ids: Iterable[int]) -> int:
    ids = list(sub_ids)
    if not ids:
        return 0
    return db.scalar(
        select(func.count(Transaction.id)).where(
            Transaction.budget_year_id == year_id, Transaction.subcategory_id.in_(ids)
        )
    )


def remove_subs_from_year(db: Session, year_id: int, sub_ids: Iterable[int]) -> None:
    """Unlink sub-items from one year and drop that year's budget rows for them. Other years
    are untouched. Callers must refuse first if the year has transactions on these items."""
    ids = list(sub_ids)
    if not ids:
        return
    for model, col in (
        (BudgetYearSubcategory, BudgetYearSubcategory.subcategory_id),
        (AnnualBudget, AnnualBudget.subcategory_id),
        (MonthlyBudget, MonthlyBudget.subcategory_id),
    ):
        db.execute(delete(model).where(model.budget_year_id == year_id, col.in_(ids)))
    db.flush()
