"""v2 (2027+) budget views: one month's rows and the whole year's overview.

Amounts are encrypted at rest, so rows are loaded and summed in Python. Investment
categories are retained wealth: they're excluded from `spent` totals and reported as
`invested` instead (same rule as v1).

`year_view` is the one place the year's figures are worked out. Every screen reads its
over/under and totals from here, so the same figure can't come out differently twice:
  over       actual: spent beyond the annual amount (never counts unspent budgets)
  projected  forecast: what the year uses if open months spend their budgets in full
             (annual - pool); shown as "heading for", never as "over"
  totals     spending and savings kept apart: plan vs actual for each, plus income"""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import BudgetCategory, BudgetMonth, BudgetYear, CategoryMonthBudget, CategoryYearBudget, Entry, IncomeEntry
from app.services.allocation import slider_max, yearly_pool
from app.services.rollup import f
from app.services.v2_recurring import due_in_month


def _spent(db: Session, by: BudgetYear) -> dict[tuple[int, int], float]:
    """(category_id, month) -> spent."""
    out: dict[tuple[int, int], float] = defaultdict(float)
    for cid, m, amt in db.execute(
        select(Entry.category_id, func.extract("month", Entry.entry_date), Entry.amount).where(Entry.budget_year_id == by.id)
    ):
        out[(cid, int(m))] += f(amt)
    return out


def _allocated(db: Session, by: BudgetYear) -> dict[tuple[int, int], float]:
    """(category_id, month) -> budgeted amount."""
    return {
        (r.category_id, r.month): f(r.amount)
        for r in db.scalars(select(CategoryMonthBudget).where(CategoryMonthBudget.budget_year_id == by.id))
    }


def _annual(db: Session, by: BudgetYear) -> dict[int, float]:
    return {
        r.category_id: f(r.amount)
        for r in db.scalars(select(CategoryYearBudget).where(CategoryYearBudget.budget_year_id == by.id))
    }


def created_months(db: Session, by: BudgetYear) -> set[int]:
    return set(db.scalars(select(BudgetMonth.month).where(BudgetMonth.budget_year_id == by.id)))


def _categories(db: Session, by: BudgetYear, used_ids: set[int]) -> list[BudgetCategory]:
    """Active categories, plus archived ones this year still has numbers for."""
    cats = db.scalars(
        select(BudgetCategory).where(BudgetCategory.user_id == by.user_id).order_by(BudgetCategory.sort_order, BudgetCategory.id)
    ).all()
    return [c for c in cats if c.archived_at is None or c.id in used_ids]


def _pool(cat: BudgetCategory, annual: dict[int, float], alloc, spent, year: int, today: date | None) -> dict | None:
    if cat.id not in annual:
        return None
    return yearly_pool(
        annual[cat.id],
        {m: a for (c, m), a in alloc.items() if c == cat.id},
        {m: s for (c, m), s in spent.items() if c == cat.id},
        year,
        today,
    )


def month_view(db: Session, by: BudgetYear, month: int, today: date | None = None) -> dict:
    alloc, spent, annual = _allocated(db, by), _spent(db, by), _annual(db, by)
    used_ids = {c for c, _ in alloc} | {c for c, _ in spent} | set(annual)
    recurring = due_in_month(db, by.user_id, by.year, month)
    rows = []
    for cat in _categories(db, by, used_ids):
        pool = _pool(cat, annual, alloc, spent, by.year, today)
        rows.append({
            "recurring": sum(a for _, a in recurring.get(cat.id, [])),
            "recurring_names": [n for n, _ in recurring.get(cat.id, [])],
            "category_id": cat.id,
            "amount": alloc.get((cat.id, month)),  # None = not budgeted this month
            "spent": spent.get((cat.id, month), 0.0),
            "annual": annual.get(cat.id),
            "pool": pool["pool"] if pool else None,
            "slider_max": slider_max(month, pool) if pool else None,
        })
    return {"year": by.year, "month": month, "created": month in created_months(db, by), "rows": rows}


def year_view(db: Session, by: BudgetYear, today: date | None = None) -> dict:
    alloc, spent, annual = _allocated(db, by), _spent(db, by), _annual(db, by)
    used_ids = {c for c, _ in alloc} | {c for c, _ in spent} | set(annual)
    cats = _categories(db, by, used_ids)
    investment = {c.id for c in cats if c.is_investment}
    created = created_months(db, by)
    income: dict[int, float] = defaultdict(float)
    for d, amt in db.execute(select(IncomeEntry.entry_date, IncomeEntry.amount).where(IncomeEntry.budget_year_id == by.id)):
        income[d.month] += f(amt)

    months = []
    for m in range(1, 13):
        months.append({
            "month": m,
            "created": m in created,
            "budget": sum(a for (c, mm), a in alloc.items() if mm == m and c not in investment),
            "spent": sum(s for (c, mm), s in spent.items() if mm == m and c not in investment),
            "invested": sum(s for (c, mm), s in spent.items() if mm == m and c in investment),
            "income": income[m],
        })
    categories = []
    for cat in cats:
        pool = _pool(cat, annual, alloc, spent, by.year, today)
        cat_spent = sum(s for (c, _), s in spent.items() if c == cat.id)
        cat_annual = annual.get(cat.id)
        categories.append({
            "category_id": cat.id,
            "is_investment": cat.is_investment,
            "annual": cat_annual,
            "allocated": sum(a for (c, _), a in alloc.items() if c == cat.id),
            "spent": cat_spent,
            "over": max(cat_spent - cat_annual, 0.0) if cat_annual is not None else None,
            "projected": cat_annual - pool["pool"] if pool else None,
            "pool": pool["pool"] if pool else None,
            "budget_by_month": [alloc.get((cat.id, m), 0.0) for m in range(1, 13)],
            "spent_by_month": [spent.get((cat.id, m), 0.0) for m in range(1, 13)],
        })
    # A category's plan is its annual amount, or the sum of its month budgets without one.
    plan = lambda c: c["annual"] if c["annual"] is not None else c["allocated"]  # noqa: E731
    totals = {
        "spending_plan": sum(plan(c) for c in categories if not c["is_investment"]),
        "spent": sum(m["spent"] for m in months),
        "savings_plan": sum(plan(c) for c in categories if c["is_investment"]),
        "saved": sum(m["invested"] for m in months),
        "income": sum(m["income"] for m in months),
    }
    return {"year": by.year, "months": months, "categories": categories, "totals": totals}
