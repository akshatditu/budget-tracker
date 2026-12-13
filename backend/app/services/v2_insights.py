"""v2 Home insights for one month: safe to spend, spending pace, comparisons with last
month and the recent average, upcoming recurring payments, and rule-based insights.

Amounts are encrypted at rest, so everything is loaded and summed in Python. Savings /
investment categories are retained wealth: they never count as spending here.

"To date" compares like with like: for the current month it means days 1..today, and the
same days of earlier months; for a finished month it means the whole month.

Pace leaves recurring payments out of both sides: rent on the 1st is known and planned,
so it isn't "running ahead". `fixed` is a category's recurring total for the month and
`fixed_to_date` the part scheduled by the counted day.

Insights carry a `scope`: "month" (this month's budgets) or "year" (annual budgets)."""
from __future__ import annotations

import calendar
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BudgetCategory, BudgetMonth, BudgetYear, CategoryMonthBudget, Entry, IncomeEntry, RecurringPayment
from app.services.rollup import f
from app.services.subscriptions import occurrences_between
from app.services.v2_budget import year_view
from app.services.v2_recurring import scheduled_in_month

# Insight thresholds, tuned in one place.
AVG_MONTHS = 3  # months behind the selected one that make "your usual"
ABOVE_USUAL_RATIO = 1.25  # spent to date at least 25% above the average to date
ABOVE_USUAL_MIN = 1000.0  # ... and at least this much more, so tiny categories stay quiet
HEADING_OVER_RATIO = 1.10  # projected month end at least 10% over budget
HEADING_OVER_MIN_DAY = 5  # too early to project before this day
MIN_ENTRIES_TO_PROJECT = 3  # with no history, only steady spending is projected in a straight line
POOL_AHEAD = 0.15  # annual pool used share ahead of the year's elapsed share by this much
BIGGEST_SHARE = 0.20  # a single entry this big a share of the month's spend is worth naming
GOOD_UNDER_SHARE = 0.75  # under budget in at least this share of budgeted categories
MAX_INSIGHTS = 20  # Home lists every category that needs attention, with a count

TONE_ORDER = {"bad": 0, "warn": 1, "info": 2, "good": 3}
YEAR_KINDS = {"pool_over", "pool_burn"}  # about the year's annual budgets, not this month


def _prev(y: int, m: int) -> tuple[int, int]:
    return (y - 1, 12) if m == 1 else (y, m - 1)


def _dim(y: int, m: int) -> int:
    return calendar.monthrange(y, m)[1]


class _Ledger:
    """The user's v2 entries, income and created months for the years an insight needs."""

    def __init__(self, db: Session, user_id: int, years: set[int]):
        rows = db.scalars(select(BudgetYear).where(
            BudgetYear.user_id == user_id, BudgetYear.year.in_(years), BudgetYear.version == 2
        )).all()
        ids = {r.id: r.year for r in rows}
        self.years = set(ids.values())
        self.entries: list[tuple[int, date, float, int | None, int]] = [
            (cid, d, f(a), rid, eid)
            for cid, d, a, rid, eid in db.execute(
                select(Entry.category_id, Entry.entry_date, Entry.amount, Entry.recurring_id, Entry.id)
                .where(Entry.budget_year_id.in_(ids))
            )
        ] if ids else []
        self.income: dict[tuple[int, int], float] = defaultdict(float)
        if ids:
            for d, a in db.execute(select(IncomeEntry.entry_date, IncomeEntry.amount).where(IncomeEntry.budget_year_id.in_(ids))):
                self.income[(d.year, d.month)] += f(a)
        self.created = {
            (ids[byid], m) for byid, m in db.execute(
                select(BudgetMonth.budget_year_id, BudgetMonth.month).where(BudgetMonth.budget_year_id.in_(ids))
            )
        } if ids else set()
        self.budget: dict[tuple[int, int, int], float] = {
            (ids[r.budget_year_id], r.month, r.category_id): f(r.amount)
            for r in db.scalars(select(CategoryMonthBudget).where(CategoryMonthBudget.budget_year_id.in_(ids)))
        } if ids else {}

    def has_month(self, y: int, m: int) -> bool:
        """A month counts for comparisons once it was created or has any spending."""
        return (y, m) in self.created or any(d.year == y and d.month == m for _, d, _, _, _ in self.entries)

    def spent_by_cat(self, y: int, m: int, upto_day: int, invest: set[int]) -> dict[int, float]:
        out: dict[int, float] = defaultdict(float)
        for cid, d, a, _, _ in self.entries:
            if d.year == y and d.month == m and d.day <= upto_day and cid not in invest:
                out[cid] += a
        return out

    def cumulative(self, y: int, m: int, invest: set[int]) -> list[float]:
        days = [0.0] * _dim(y, m)
        for cid, d, a, _, _ in self.entries:
            if d.year == y and d.month == m and cid not in invest:
                days[d.day - 1] += a
        run, out = 0.0, []
        for v in days:
            run += v
            out.append(round(run, 2))
        return out


def _upcoming(db: Session, user_id: int, start: date, end: date, invest: set[int]) -> list[dict]:
    """Expense recurring payments still to post between start and end (inclusive)."""
    if start > end:
        return []
    out = []
    for r in db.scalars(select(RecurringPayment).where(
        RecurringPayment.user_id == user_id, RecurringPayment.active.is_(True), RecurringPayment.kind == "expense"
    )):
        for d in occurrences_between(r, start, end):
            out.append({
                "name": r.name, "category_id": r.category_id, "date": d, "amount": f(r.amount),
                "is_investment": r.category_id in invest,
            })
    return sorted(out, key=lambda u: (u["date"], u["name"]))


def month_insights(db: Session, by: BudgetYear, month: int, today: date | None = None) -> dict:
    today = today or date.today()
    y = by.year
    dim = _dim(y, month)
    first, last = date(y, month, 1), date(y, month, dim)
    is_current = first <= today <= last
    if today > last:
        day = dim
    elif is_current:
        day = today.day
    else:
        day = 0

    cats = db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == by.user_id)).all()
    invest = {c.id for c in cats if c.is_investment}
    year_now = year_view(db, by, today)

    # The months behind this one: last month and the ones that make the average.
    back, ym = [], (y, month)
    for _ in range(AVG_MONTHS):
        ym = _prev(*ym)
        back.append(ym)
    led = _Ledger(db, by.user_id, {y} | {yy for yy, _ in back})
    created = (y, month) in led.created

    spent = led.spent_by_cat(y, month, day, invest)
    budget = {cid: a for (yy, mm, cid), a in led.budget.items() if yy == y and mm == month}
    total_spent = sum(spent.values())
    total_budget = sum(a for cid, a in budget.items() if cid not in invest)
    invested = sum(a for cid, d, a, _, _ in led.entries if d.year == y and d.month == month and d.day <= day and cid in invest)

    def to_date(yy: int, mm: int) -> dict[int, float]:
        return led.spent_by_cat(yy, mm, min(day, _dim(yy, mm)) if day < dim else _dim(yy, mm), invest)

    lm = back[0]
    last_month = to_date(*lm) if led.has_month(*lm) and day > 0 else None
    prior = [ym for ym in back if led.has_month(*ym)] if day > 0 else []
    avg: dict[int, float] | None = None
    avg_full: dict[int, float] = defaultdict(float)  # whole-month average, for projecting the rest of this month
    if prior:
        avg = defaultdict(float)
        for ym in prior:
            for cid, a in to_date(*ym).items():
                avg[cid] += a / len(prior)
            for cid, a in led.spent_by_cat(*ym, _dim(*ym), invest).items():
                avg_full[cid] += a / len(prior)
    counts: dict[int, int] = defaultdict(int)
    for cid, d, _, _, _ in led.entries:
        if d.year == y and d.month == month and d.day <= day:
            counts[cid] += 1

    # Safe to spend: the month's spending budget less what's spent and what recurring still takes.
    upcoming = _upcoming(db, by.user_id, max(first, today + timedelta(days=1)), last, invest) if today <= last else []
    safe = None
    if is_current and created:
        due = sum(u["amount"] for u in upcoming if not u["is_investment"])
        left = total_budget - total_spent - due
        days_left = dim - today.day + 1
        safe = {"left": left, "upcoming": due, "days_left": days_left, "per_day": max(left, 0.0) / days_left}

    # Recurring payments scheduled this month (posted or not), by category.
    fixed: dict[int, float] = defaultdict(float)
    fixed_to_date: dict[int, float] = defaultdict(float)
    for cid, _, d, a in scheduled_in_month(db, by.user_id, y, month):
        if cid is None or cid in invest:
            continue
        fixed[cid] += a
        if d.day <= day:
            fixed_to_date[cid] += a

    ids = set(spent) | {cid for cid in budget if cid not in invest}
    categories = sorted(
        (
            {
                "category_id": cid,
                "spent": spent.get(cid, 0.0),
                "budget": budget.get(cid),
                "last_month": last_month.get(cid, 0.0) if last_month is not None else None,
                "average": avg.get(cid, 0.0) if avg is not None else None,
                "fixed": fixed.get(cid, 0.0),
                "fixed_to_date": fixed_to_date.get(cid, 0.0),
            }
            for cid in ids
        ),
        key=lambda r: -r["spent"],
    )
    # The flexible part of the month: budget and spending with recurring payments taken out.
    flex = {
        "budget": sum(max((r["budget"] or 0.0) - r["fixed"], 0.0) for r in categories if r["budget"] is not None),
        "spent": sum(max(r["spent"] - r["fixed_to_date"], 0.0) for r in categories),
    }

    # How the month's plan compares with its income (logged plus salary still to come).
    savings_plan = sum(a for cid, a in budget.items() if cid in invest)
    income_due = sum(a for _, _, d, a in scheduled_in_month(db, by.user_id, y, month, "income") if d > today) if is_current else 0.0
    plan = {"spending": total_budget, "savings": savings_plan, "income": led.income[(y, month)] + income_due}

    # Month budgets above an even 1/12 share of their category's annual amount: money
    # moved in from the rest of the year (left over from earlier months, usually).
    annual = {c["category_id"]: c["annual"] for c in year_now["categories"] if c["annual"]}
    above_share = sum(max(a - annual[cid] / 12, 0.0) for cid, a in budget.items() if cid in annual and cid not in invest)

    income = led.income[(y, month)]
    lm_income = led.income[lm]
    lm_full = led.spent_by_cat(*lm, _dim(*lm), invest) if led.has_month(*lm) else None
    insights = _rules(
        led=led, y=y, month=month, day=day, dim=dim, is_current=is_current, created=created,
        categories=categories, avg_full=avg_full if avg is not None else None, counts=counts, invest=invest, total_spent=total_spent, income=income,
        lm_income=lm_income, lm_spent=sum(lm_full.values()) if lm_full is not None else None,
        year=year_now,
    )

    return {
        "year": y,
        "month": month,
        "created": created,
        "is_current": is_current,
        "day": day,
        "days_in_month": dim,
        "budget": total_budget,
        "spent": total_spent,
        "invested": invested,
        "income": income,
        "safe_to_spend": safe,
        "flex": flex,
        "plan": plan,
        "above_share": round(above_share, 2),
        "pace": {
            "this_month": led.cumulative(y, month, invest)[:day],
            "last_month": led.cumulative(*lm, invest) if led.has_month(*lm) else None,
        },
        "compare": {
            "last_month": sum(last_month.values()) if last_month is not None else None,
            "average": sum(avg.values()) if avg is not None else None,
            "average_months": len(prior),
        },
        "categories": categories,
        "upcoming": upcoming,
        "insights": insights,
    }


def _projected(r: dict, avg_full: dict[int, float] | None, count: int, day: int, dim: int) -> float | None:
    """Month-end estimate for a category. With history: spent so far plus what usually
    comes after this day (so rent paid on the 1st doesn't project to 30x). Without it,
    a straight line, but only for steady spending (a few entries), not one lump."""
    s, cid = r["spent"], r["category_id"]
    if avg_full is not None and r["average"] is not None:
        return s + max(avg_full.get(cid, 0.0) - r["average"], 0.0)
    if count >= MIN_ENTRIES_TO_PROJECT:
        return s / day * dim
    return None


def _rules(*, led, y, month, day, dim, is_current, created, categories, avg_full, counts, invest, total_spent, income, lm_income, lm_spent, year) -> list[dict]:
    """Rule-based insights, most important first. Each is structured data; the frontend words it."""
    out: list[dict] = []
    if day == 0:
        return out

    for r in categories:
        b, s = r["budget"], r["spent"]
        if b is not None and b > 0 and s > b:
            out.append({"kind": "over_budget", "tone": "bad", "category_id": r["category_id"], "amount": s - b})
        elif b is not None and b > 0 and is_current and day >= HEADING_OVER_MIN_DAY:
            projected = _projected(r, avg_full, counts.get(r["category_id"], 0), day, dim)
            if projected is not None and projected > b * HEADING_OVER_RATIO:
                out.append({"kind": "heading_over", "tone": "warn", "category_id": r["category_id"], "amount": projected - b})
        flagged = any(i.get("category_id") == r["category_id"] for i in out)
        a = r["average"]
        if not flagged and a and s >= a * ABOVE_USUAL_RATIO and s - a >= ABOVE_USUAL_MIN:
            out.append({"kind": "above_usual", "tone": "warn", "category_id": r["category_id"], "amount": s - a, "pct": (s - a) / a * 100})

    if created:
        unplanned = [r for r in categories if r["budget"] is None and r["spent"] > 0]
        if unplanned:
            out.append({"kind": "unplanned", "tone": "warn", "amount": sum(r["spent"] for r in unplanned), "count": len(unplanned)})

    # Annual pools: share used vs share of the year gone (by the end of the selected day).
    # Only on the month in progress: a finished month can't act on the year's budgets, and
    # repeating the year's figures on every month made them look like that month's.
    elapsed = (date(y, month, max(day, 1)).timetuple().tm_yday) / (366 if calendar.isleap(y) else 365)
    for c in year["categories"] if is_current else []:
        if c["annual"] and c["category_id"] not in invest:
            used = c["spent"] / c["annual"]
            if c["over"]:
                out.append({"kind": "pool_over", "tone": "bad", "category_id": c["category_id"], "amount": c["over"]})
            elif used - elapsed >= POOL_AHEAD:
                out.append({"kind": "pool_burn", "tone": "warn", "category_id": c["category_id"], "pct": used * 100, "months_left": 12 - month})

    # Recurring payments that posted a different amount this month than last time.
    by_rec: dict[int, list[tuple[date, int, float, int]]] = defaultdict(list)
    for cid, d, a, rid, eid in led.entries:
        if rid is not None:
            by_rec[rid].append((d, eid, a, cid))
    for rid, rows in by_rec.items():
        rows.sort()
        if len(rows) >= 2:
            (d1, _, a1, _), (d2, _, a2, cid) = rows[-2], rows[-1]
            if d2.year == y and d2.month == month and d2.day <= day and abs(a2 - a1) >= 0.01:
                out.append({"kind": "recurring_changed", "tone": "info", "category_id": cid, "amount": a2, "previous": a1})

    month_entries = [(a, cid) for cid, d, a, _, _ in led.entries if d.year == y and d.month == month and d.day <= day and cid not in invest]
    # A category's only entry (rent, a yearly fee) is a fixed bill, not news.
    month_entries = [(a, cid) for a, cid in month_entries if sum(c == cid for _, c in month_entries) > 1]
    if month_entries and total_spent > 0:
        big, cid = max(month_entries)
        if big >= total_spent * BIGGEST_SHARE:
            out.append({"kind": "biggest", "tone": "info", "category_id": cid, "amount": big})

    budgeted = [r for r in categories if r["budget"]]
    under = [r for r in budgeted if r["spent"] <= r["budget"]]
    if not is_current and len(budgeted) >= 3 and len(under) / len(budgeted) >= GOOD_UNDER_SHARE:  # only once the month is done
        out.append({"kind": "under_budget", "tone": "good", "count": len(under), "of": len(budgeted)})

    if not is_current and income > 0 and lm_income > 0 and lm_spent is not None:
        rate, lm_rate = (income - total_spent) / income * 100, (lm_income - lm_spent) / lm_income * 100
        if rate > lm_rate:
            out.append({"kind": "savings_up", "tone": "good", "pct": rate, "previous": lm_rate})

    for i in out:
        i["scope"] = "year" if i["kind"] in YEAR_KINDS else "month"
    # Most serious first; within a tone, the biggest amount first.
    out.sort(key=lambda i: (TONE_ORDER[i["tone"]], -(i.get("amount") or 0)))
    return out[:MAX_INSIGHTS]
