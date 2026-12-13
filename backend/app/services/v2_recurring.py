"""v2 recurring catch-up posting and month pre-fill.

Same lazy, cursor-based model as v1 (services/subscriptions.py) and the same schedule
math. Expenses post into their category even when the month isn't created yet (the
entry is then Unplanned), so nothing is lost. Only v2 years receive postings (occurrences
falling in a classic year are skipped); a year that doesn't exist yet halts the cursor
until it's created."""
from __future__ import annotations

import calendar
from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BudgetYear, Entry, IncomeEntry, RecurringPayment, User
from app.services.rollup import f
from app.services.subscriptions import _in_range, next_after, occurrences_between


def post_due(db: Session, user: User, today: date) -> int:
    items = db.scalars(
        select(RecurringPayment)
        .where(
            RecurringPayment.user_id == user.id,
            RecurringPayment.active.is_(True),
            RecurringPayment.next_due_date <= today,
        )
        .with_for_update()
    ).all()
    years = {y: (yid, v) for y, yid, v in db.execute(
        select(BudgetYear.year, BudgetYear.id, BudgetYear.version).where(
            BudgetYear.user_id == user.id, BudgetYear.live.is_(True)  # a year with two copies posts into its live one
        )
    )}
    posted = 0
    for r in items:
        while r.next_due_date <= today and _in_range(r, r.next_due_date):
            if r.next_due_date.year not in years:
                break  # wait until that year is created
            by_id, version = years[r.next_due_date.year]
            if version != 2:
                # A classic (v1) year never gets v2 postings: skip that occurrence.
                r.next_due_date = next_after(r, r.next_due_date)
                continue
            common = dict(user_id=user.id, budget_year_id=by_id, entry_date=r.next_due_date, amount=r.amount, recurring_id=r.id)
            if r.kind == "income":
                db.add(IncomeEntry(source=r.name, **common))
            else:
                db.add(Entry(category_id=r.category_id, note=r.name, **common))
            posted += 1
            r.next_due_date = next_after(r, r.next_due_date)
    db.commit()
    return posted


def scheduled_in_month(db: Session, user_id: int, year: int, month: int, kind: str = "expense") -> list[tuple[int | None, str, date, float]]:
    """(category_id, name, date, amount) for every occurrence of the user's active recurring
    payments of `kind` falling in the month, including ones already posted."""
    start = date(year, month, 1)
    end = date(year, month, calendar.monthrange(year, month)[1])
    out = []
    for r in db.scalars(select(RecurringPayment).where(
        RecurringPayment.user_id == user_id, RecurringPayment.active.is_(True), RecurringPayment.kind == kind
    )):
        # Count from the schedule anchor, not the cursor, so already-posted ones count too.
        shadow = type("S", (), {"start_date": r.start_date, "frequency": r.frequency, "end_date": r.end_date, "next_due_date": r.start_date})
        for d in occurrences_between(shadow, start, end):
            out.append((r.category_id, r.name, d, f(r.amount)))
    return out


def due_in_month(db: Session, user_id: int, year: int, month: int) -> dict[int, list[tuple[str, float]]]:
    """category_id -> [(name, amount)] for expense occurrences falling in the month,
    including ones already posted (used to pre-fill a month's budget)."""
    out: dict[int, list[tuple[str, float]]] = defaultdict(list)
    for cid, name, _, amount in scheduled_in_month(db, user_id, year, month):
        out[cid].append((name, amount))
    return out
