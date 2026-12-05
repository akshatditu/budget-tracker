"""v2 budget math for one category in one year.

Monthly category: each month's amount stands alone; the year total is the sum of months.

Yearly category with annual amount A. Each month "uses" part of A:
    closed month (before the current one)   used = spent
    current or future month                 used = max(allocated, spent)
    pool = A - sum(used)

So overspending a closed month shrinks the pool, and anything left unspent returns to
it. The current month counts whichever is larger, so overspend shows up immediately.
A pool below zero is allowed (shown as "over annual"); nothing here blocks.

Slider cap for an open (current/future) month m: the largest allocation that keeps the
pool >= 0, i.e. pool + used(m). Closed months don't touch the pool, so they have no cap.
"""
from __future__ import annotations

from datetime import date


def closed_months(year: int, today: date | None = None) -> int:
    """How many months of `year` are fully over (Jan..N). The current month is open."""
    today = today or date.today()
    if year < today.year:
        return 12
    if year > today.year:
        return 0
    return today.month - 1


def month_used(month: int, allocated: float, spent: float, closed: int) -> float:
    return spent if month <= closed else max(allocated, spent)


def yearly_pool(
    annual: float,
    allocated: dict[int, float],
    spent: dict[int, float],
    year: int,
    today: date | None = None,
) -> dict:
    """Pool figures for a Yearly category. `allocated` / `spent` map month -> amount."""
    closed = closed_months(year, today)
    months = set(allocated) | set(spent)
    used = {m: month_used(m, allocated.get(m, 0.0), spent.get(m, 0.0), closed) for m in months}
    pool = annual - sum(used.values())
    return {
        "annual": annual,
        "allocated": sum(allocated.values()),
        "spent": sum(spent.values()),
        "pool": pool,
        "over_annual": max(0.0, -pool),
        "closed_months": closed,
        "used": used,
    }


def slider_max(month: int, pool: dict) -> float | None:
    """Largest allocation for `month` that keeps the pool >= 0 (None for closed months)."""
    if month <= pool["closed_months"]:
        return None
    return max(0.0, pool["pool"] + pool["used"].get(month, 0.0))
