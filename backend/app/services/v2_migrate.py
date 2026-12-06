"""Copy a classic (v1) year onto v2, side by side, without touching the classic rows.

The classic copy is only read. The v2 copy is a second BudgetYear row for the same year
(version 2, not live until the user switches), plus whatever new categories the mapping
asks for (marked `migrated_for_year`). Every copied entry and income entry remembers the
classic row it came from, so `verify` can match them one to one and `rollback` removes
exactly what the copy added.

Mapping: each classic item (sub-category) goes into one v2 category, either an existing
one or a new one by name. Month budgets use the classic Revised amount; annual amounts
are summed per category; spend keeps its date, amount and note (the note is prefixed with
the old item name when it differs from the category's). Amounts are encrypted, so all
totals are computed here in Python."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, exists, func, or_, select, union
from sqlalchemy.orm import Session

from app.models import (
    AnnualBudget,
    BudgetCategory,
    BudgetMonth,
    BudgetRevisionDraft,
    BudgetYear,
    BudgetYearCategory,
    BudgetYearSubcategory,
    Category,
    CategoryMonthBudget,
    CategoryYearBudget,
    Entry,
    Income,
    IncomeEntry,
    MonthlyBudget,
    MonthlySetting,
    RecurringPayment,
    Subcategory,
    Transaction,
    User,
)
from app.services.rollup import f

# Classic item name -> suggested v2 category name (used when the user has that category,
# or as the new category's name). Anything else maps to a category of the same name.
SUGGESTED = {
    "grocery": "Groceries",
    "swiggy/zomato": "Eating out",
    "food delivery": "Eating out",
    "dining out": "Eating out",
    "fuel+fastag": "Fuel",
    "fuel/transport": "Fuel",
    "trips": "Travel",
    "trips/travel": "Travel",
    "medicine": "Health",
    "clothing": "Shopping",
    "miscellaneous": "Others",
    "phone/wifi bill": "Bills & utilities",
    "wifi/mobile": "Bills & utilities",
    "electricity": "Bills & utilities",
    "water/gas": "Bills & utilities",
    "term insurance": "Insurance",
    "spouse health insurance": "Insurance",
    "bike+car insurance": "Insurance",
    "vehicle insurance": "Insurance",
    "rent + electricity": "Rent",
    "gym+protein": "Gym",
    "gym/health": "Gym",
    "job study": "Education",
    "going out/gifts": "Gifts and Donation",
    "ott+subscriptions": "Subscriptions",
    "ott/subscriptions": "Subscriptions",
    "sips": "Investments",
    "sip/mutual funds": "Investments",
    "mf+stocks": "Investments",
    "stocks": "Investments",
}


@dataclass
class MapRow:
    subcategory_id: int
    category_id: int | None = None  # an existing v2 category ...
    new_name: str | None = None  # ... or a new one (rows sharing a name share it)
    is_investment: bool = False  # new categories only
    archived: bool = False  # new categories only: shown in this year, hidden from later pickers


def copies(db: Session, user: User, year: int) -> tuple[BudgetYear | None, BudgetYear | None]:
    rows = db.scalars(select(BudgetYear).where(BudgetYear.user_id == user.id, BudgetYear.year == year)).all()
    return next((r for r in rows if r.version == 1), None), next((r for r in rows if r.version == 2), None)


def _classic_or_400(db: Session, user: User, year: int) -> BudgetYear:
    v1, _ = copies(db, user, year)
    if v1 is None:
        raise HTTPException(400, f"{year} has no classic budget to move")
    return v1


def _items(db: Session, v1: BudgetYear) -> list[tuple[Subcategory, Category]]:
    """Every classic item the year shows or has numbers for."""
    used = union(
        select(Transaction.subcategory_id).where(Transaction.budget_year_id == v1.id),
        select(MonthlyBudget.subcategory_id).where(MonthlyBudget.budget_year_id == v1.id),
        select(AnnualBudget.subcategory_id).where(AnnualBudget.budget_year_id == v1.id),
    )
    return db.execute(
        select(Subcategory, Category)
        .join(Category, Category.id == Subcategory.category_id)
        .where(Subcategory.user_id == v1.user_id, or_(Subcategory.visible_in(v1.year), Subcategory.id.in_(used)))
        .order_by(Category.sort_order, Category.id, Subcategory.sort_order, Subcategory.id)
    ).all()


def proposal(db: Session, user: User, year: int) -> list[dict]:
    """The mapping sheet's starting point, one row per classic item."""
    v1 = _classic_or_400(db, user, year)
    cats = {c.name.lower(): c for c in db.scalars(
        select(BudgetCategory).where(BudgetCategory.user_id == user.id, BudgetCategory.archived_at.is_(None))
    )}
    txns = dict(db.execute(
        select(Transaction.subcategory_id, func.count()).where(Transaction.budget_year_id == v1.id).group_by(Transaction.subcategory_id)
    ).all())
    out = []
    for sub, cat in _items(db, v1):
        target = SUGGESTED.get(sub.name.strip().lower(), sub.name.strip())
        existing = cats.get(target.lower())
        investment = cat.kind == "investment"
        out.append({
            "subcategory_id": sub.id,
            "item": sub.name,
            "section": cat.name,
            "is_investment": investment,
            "txns": txns.get(sub.id, 0),
            "category_id": existing.id if existing else None,
            "new_name": None if existing else target,
        })
    return out


def build_copy(db: Session, user: User, year: int, rows: list[MapRow]) -> BudgetYear:
    """Create the v2 copy (not committed). Raises 4xx on a bad mapping."""
    v1, v2 = copies(db, user, year)
    if v1 is None:
        raise HTTPException(400, f"{year} has no classic budget to move")
    if v2 is not None:
        raise HTTPException(409, f"{year} already has a new copy: roll it back first to copy again")

    item_name, target = _targets(db, user, year, v1, rows)

    v2 = BudgetYear(user_id=user.id, year=year, version=2, live=False)
    db.add(v2)
    db.flush()
    db.add_all(BudgetMonth(user_id=user.id, budget_year_id=v2.id, month=m) for m in range(1, 13))

    month_amt: dict[tuple[int, int], float] = defaultdict(float)
    for mb in db.scalars(select(MonthlyBudget).where(MonthlyBudget.budget_year_id == v1.id)):
        month_amt[(target[mb.subcategory_id].id, mb.month)] += f(mb.revised_amount)
    db.add_all(
        CategoryMonthBudget(user_id=user.id, budget_year_id=v2.id, category_id=c, month=m, amount=round(a, 2))
        for (c, m), a in month_amt.items() if round(a, 2) != 0
    )
    annual: dict[int, float] = defaultdict(float)
    for ab in db.scalars(select(AnnualBudget).where(AnnualBudget.budget_year_id == v1.id)):
        annual[target[ab.subcategory_id].id] += f(ab.initial_amount)
    db.add_all(
        CategoryYearBudget(user_id=user.id, budget_year_id=v2.id, category_id=c, amount=round(a, 2))
        for c, a in annual.items() if round(a, 2) != 0
    )
    _copy_ledger(db, v1, v2, item_name, target)
    return v2


def _targets(db: Session, user: User, year: int, v1: BudgetYear, rows: list[MapRow]) -> tuple[dict[int, str], dict[int, BudgetCategory]]:
    """Item names, and the v2 category each classic item goes into (creating new ones)."""
    by_sub = {r.subcategory_id: r for r in rows}
    items = _items(db, v1)
    missing = [s.name for s, _ in items if s.id not in by_sub]
    if missing:
        raise HTTPException(400, f"Pick a category for: {', '.join(missing)}")
    item_name = {s.id: s.name for s, _ in items}

    own = {c.id: c for c in db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == user.id))}
    # Reuse a category by name: active ones, or ones an earlier copy of this year made ("2026 only" ones are archived).
    by_name = {c.name.lower(): c for c in own.values() if c.archived_at is None or c.migrated_for_year == year}
    order = max((c.sort_order for c in own.values()), default=-1) + 1
    target: dict[int, BudgetCategory] = {}
    for sub_id in item_name:
        r = by_sub[sub_id]
        if r.category_id is not None:
            if r.category_id not in own:
                raise HTTPException(404, "Category not found")
            target[sub_id] = own[r.category_id]
            continue
        name = (r.new_name or "").strip()
        if not name:
            raise HTTPException(400, f"Name the new category for {item_name[sub_id]}")
        cat = by_name.get(name.lower())
        if cat is None:
            cat = BudgetCategory(
                user_id=user.id, name=name, sort_order=order, migrated_for_year=year,
                icon="savings" if r.is_investment else "tag", color="indigo" if r.is_investment else "slate",
                is_investment=r.is_investment, archived_at=datetime.now(timezone.utc) if r.archived else None,
            )
            db.add(cat)
            order += 1
            by_name[name.lower()] = cat
        target[sub_id] = cat
    db.flush()
    return item_name, target


def _copy_ledger(db: Session, v1: BudgetYear, v2: BudgetYear, item_name: dict[int, str], target: dict[int, BudgetCategory]) -> tuple[int, int]:
    """Copy classic transactions and income not copied yet. Returns (entries, incomes) added."""
    done_t = set(db.scalars(select(Entry.source_transaction_id).where(Entry.budget_year_id == v2.id, Entry.source_transaction_id.isnot(None))))
    done_i = set(db.scalars(select(IncomeEntry.source_income_id).where(IncomeEntry.budget_year_id == v2.id, IncomeEntry.source_income_id.isnot(None))))
    user_id, year = v1.user_id, v1.year
    added_t = added_i = 0
    for t in db.scalars(select(Transaction).where(Transaction.budget_year_id == v1.id).order_by(Transaction.id)):
        if t.id in done_t:
            continue
        added_t += 1
        cat = target[t.subcategory_id]
        note = t.note
        if item_name[t.subcategory_id].strip().lower() != cat.name.lower():
            note = f"{item_name[t.subcategory_id]} · {note}" if note else item_name[t.subcategory_id]
        db.add(Entry(
            user_id=user_id, budget_year_id=v2.id, category_id=cat.id, entry_date=t.txn_date,
            amount=t.amount, note=note[:255] if note else None, source_transaction_id=t.id,
        ))
    for i in db.scalars(select(Income).where(Income.budget_year_id == v1.id).order_by(Income.id)):
        if i.id in done_i:
            continue
        added_i += 1
        db.add(IncomeEntry(
            user_id=user_id, budget_year_id=v2.id, entry_date=i.income_date or date(year, i.month, 1),
            source=i.source, amount=i.amount, note=i.note, source_income_id=i.id,
        ))
    db.flush()
    return added_t, added_i


def catch_up(db: Session, user: User, year: int, rows: list[MapRow]) -> dict:
    """Copy classic transactions and income added since the copy, keeping everything logged
    in the new copy. Not committed."""
    v1, v2 = copies(db, user, year)
    if v1 is None or v2 is None:
        raise HTTPException(404, f"{year} needs both a classic and a new copy to catch up")
    # Items already in the copy keep the category they went to; the rest use the sheet, else the suggestion.
    sheet = {p["subcategory_id"]: MapRow(p["subcategory_id"], p["category_id"], p["new_name"], p["is_investment"]) for p in proposal(db, user, year)}
    sheet.update({r.subcategory_id: r for r in rows})
    for sub_id, cat_id in db.execute(
        select(Transaction.subcategory_id, Entry.category_id)
        .join(Entry, Entry.source_transaction_id == Transaction.id)
        .where(Transaction.budget_year_id == v1.id, Entry.budget_year_id == v2.id)
    ).all():
        sheet[sub_id] = MapRow(sub_id, cat_id)
    item_name, target = _targets(db, user, year, v1, list(sheet.values()))
    entries, incomes = _copy_ledger(db, v1, v2, item_name, target)
    return {"entries": entries, "incomes": incomes}


def export_classic(db: Session, user: User, year: int) -> str:
    """Everything in the classic copy as one CSV, kept before it is deleted."""
    import csv
    import io

    v1 = _classic_or_400(db, user, year)
    names = {s.id: (c.name, s.name) for s, c in db.execute(
        select(Subcategory, Category).join(Category, Category.id == Subcategory.category_id).where(Subcategory.user_id == user.id)
    ).all()}
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["record", "section", "item", "month", "date", "amount", "initial", "revised", "source", "note"])
    for t in db.scalars(select(Transaction).where(Transaction.budget_year_id == v1.id).order_by(Transaction.txn_date, Transaction.id)):
        w.writerow(["transaction", *names[t.subcategory_id], t.txn_date.month, t.txn_date, f(t.amount), "", "", "", t.note or ""])
    for mb in db.scalars(select(MonthlyBudget).where(MonthlyBudget.budget_year_id == v1.id).order_by(MonthlyBudget.month, MonthlyBudget.id)):
        w.writerow(["month_budget", *names[mb.subcategory_id], mb.month, "", "", f(mb.initial_amount), f(mb.revised_amount), "", ""])
    for ab in db.scalars(select(AnnualBudget).where(AnnualBudget.budget_year_id == v1.id)):
        w.writerow(["annual_budget", *names[ab.subcategory_id], "", "", "", f(ab.initial_amount), "", "", ""])
    for i in db.scalars(select(Income).where(Income.budget_year_id == v1.id).order_by(Income.month, Income.id)):
        w.writerow(["income", "", "", i.month, i.income_date or "", f(i.amount), "", "", i.source, i.note or ""])
    for ms in db.scalars(select(MonthlySetting).where(MonthlySetting.budget_year_id == v1.id).order_by(MonthlySetting.month)):
        w.writerow(["month_setting", "", "", ms.month, "", "", "", "", "",
                    f"spend_limit={'' if ms.spend_limit is None else f(ms.spend_limit)}; "
                    f"opening_carry_forward={'' if ms.opening_carry_forward is None else f(ms.opening_carry_forward)}; "
                    f"notes={ms.notes or ''}"])
    return out.getvalue()


def delete_classic(db: Session, user: User, year: int) -> None:
    """Remove the classic copy for good, once the new copy is live and matches it. The
    sections and items themselves are kept (other years or recurring may use them).
    Not committed."""
    v1, v2 = copies(db, user, year)
    if v1 is None:
        raise HTTPException(404, f"{year} has no classic copy")
    if v2 is None or not v2.live:
        raise HTTPException(400, f"Make new {year} the main copy before deleting classic {year}")
    # Every classic transaction and income row must be in the new copy (edits made there since are fine).
    copied_t = set(db.scalars(select(Entry.source_transaction_id).where(Entry.budget_year_id == v2.id)))
    copied_i = set(db.scalars(select(IncomeEntry.source_income_id).where(IncomeEntry.budget_year_id == v2.id)))
    missing_t = [t for t in db.scalars(select(Transaction.id).where(Transaction.budget_year_id == v1.id)) if t not in copied_t]
    missing_i = [i for i in db.scalars(select(Income.id).where(Income.budget_year_id == v1.id)) if i not in copied_i]
    if missing_t or missing_i:
        raise HTTPException(409, f"{len(missing_t)} transactions and {len(missing_i)} income entries from classic {year} "
                                 f"aren't in new {year} yet: catch up first")
    for model in (Transaction, MonthlyBudget, AnnualBudget, Income, MonthlySetting, BudgetYearCategory, BudgetYearSubcategory, BudgetRevisionDraft):
        db.execute(delete(model).where(model.budget_year_id == v1.id))
    db.delete(v1)  # anything else under the year goes with it (ON DELETE CASCADE)
    db.flush()


def verify(db: Session, user: User, year: int) -> dict:
    """Compare the classic and new copies: every transaction and income row copied once
    with the same date and amount, and the same totals per month."""
    v1, v2 = copies(db, user, year)
    if v1 is None or v2 is None:
        raise HTTPException(404, f"{year} needs both a classic and a new copy to compare")
    problems: list[str] = []

    kind = dict(db.execute(
        select(Subcategory.id, Category.kind).join(Category, Category.id == Subcategory.category_id).where(Subcategory.user_id == user.id)
    ).all())
    investment = set(db.scalars(select(BudgetCategory.id).where(BudgetCategory.user_id == user.id, BudgetCategory.is_investment.is_(True))))

    txns = db.scalars(select(Transaction).where(Transaction.budget_year_id == v1.id)).all()
    entries = db.scalars(select(Entry).where(Entry.budget_year_id == v2.id)).all()
    copied = {e.source_transaction_id: e for e in entries if e.source_transaction_id is not None}
    extra = [e for e in entries if e.source_transaction_id is None]
    cat_of_sub: dict[int, int] = {}
    for t in txns:
        e = copied.get(t.id)
        if e is None:
            problems.append(f"Transaction on {t.txn_date} for {f(t.amount):,.2f} was not copied")
            continue
        if e.entry_date != t.txn_date or round(f(e.amount), 2) != round(f(t.amount), 2):
            problems.append(f"Transaction on {t.txn_date} for {f(t.amount):,.2f} was copied as {e.entry_date} for {f(e.amount):,.2f}")
        if cat_of_sub.setdefault(t.subcategory_id, e.category_id) != e.category_id:
            problems.append(f"Transactions of one 2026 item landed in different categories (on {t.txn_date})")
        if (kind.get(t.subcategory_id) == "investment") != (e.category_id in investment):
            problems.append(f"Transaction on {t.txn_date} for {f(t.amount):,.2f} changed between spending and investment")
    if len(copied) > len(txns):
        problems.append(f"{len(copied) - len(txns)} copied entries have no classic transaction")

    def by_month(rows, d, amt, is_inv):
        out = [[0.0, 0.0] for _ in range(12)]
        for r in rows:
            out[d(r).month - 1][1 if is_inv(r) else 0] += f(amt(r))
        return out

    old_m = by_month(txns, lambda t: t.txn_date, lambda t: t.amount, lambda t: kind.get(t.subcategory_id) == "investment")
    new_m = by_month(copied.values(), lambda e: e.entry_date, lambda e: e.amount, lambda e: e.category_id in investment)
    old_b = [0.0] * 12
    for mb in db.scalars(select(MonthlyBudget).where(MonthlyBudget.budget_year_id == v1.id)):
        old_b[mb.month - 1] += f(mb.revised_amount)
    new_b = [0.0] * 12
    for cb in db.scalars(select(CategoryMonthBudget).where(CategoryMonthBudget.budget_year_id == v2.id)):
        new_b[cb.month - 1] += f(cb.amount)
    incomes = db.scalars(select(Income).where(Income.budget_year_id == v1.id)).all()
    inc_new = [i for i in db.scalars(select(IncomeEntry).where(IncomeEntry.budget_year_id == v2.id)) if i.source_income_id is not None]
    old_i = [0.0] * 12
    for i in incomes:
        old_i[i.month - 1] += f(i.amount)
    new_i = [0.0] * 12
    for i in inc_new:
        new_i[i.entry_date.month - 1] += f(i.amount)

    def check(label, old, new):
        ok = round(old, 2) == round(new, 2)
        return {"label": label, "classic": round(old, 2), "new": round(new, 2), "ok": ok}

    checks = [
        check("Transactions copied", len(txns), len(copied)),
        check("Income entries copied", len(incomes), len(inc_new)),
        check("Total spent", sum(m[0] for m in old_m), sum(m[0] for m in new_m)),
        check("Total invested", sum(m[1] for m in old_m), sum(m[1] for m in new_m)),
        check("Total budget (Revised)", sum(old_b), sum(new_b)),
        check("Total income", sum(old_i), sum(new_i)),
    ]
    months = []
    for m in range(12):
        row = {
            "month": m + 1,
            "spent": check("spent", old_m[m][0], new_m[m][0]),
            "invested": check("invested", old_m[m][1], new_m[m][1]),
            "budget": check("budget", old_b[m], new_b[m]),
            "income": check("income", old_i[m], new_i[m]),
        }
        months.append(row)
        for k in ("spent", "invested", "budget", "income"):
            if not row[k]["ok"]:
                problems.append(f"Month {m + 1} {k}: classic {row[k]['classic']:,.2f}, new {row[k]['new']:,.2f}")
    ok = not problems and all(c["ok"] for c in checks)
    return {"ok": ok, "checks": checks, "months": months, "problems": problems, "logged_in_new": len(extra)}


def rollback(db: Session, user: User, year: int) -> None:
    """Delete the new copy and the categories it created that nothing else uses. The
    classic copy becomes live again. Not committed."""
    v1, v2 = copies(db, user, year)
    if v2 is None:
        raise HTTPException(404, f"{year} has no new copy to roll back")
    if v1 is None:
        raise HTTPException(400, f"{year} has no classic copy to go back to")
    for model in (Entry, IncomeEntry, CategoryMonthBudget, CategoryYearBudget, BudgetMonth):
        db.execute(delete(model).where(model.budget_year_id == v2.id))
    db.delete(v2)
    db.flush()
    v1.live = True
    for cat in db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == user.id, BudgetCategory.migrated_for_year == year)):
        used = db.scalar(select(
            exists().where(Entry.category_id == cat.id)
            | exists().where(CategoryMonthBudget.category_id == cat.id)
            | exists().where(CategoryYearBudget.category_id == cat.id)
            | exists().where(RecurringPayment.category_id == cat.id)
        ))
        if not used:
            db.delete(cat)
    db.flush()


def set_live(db: Session, user: User, year: int, version: int) -> None:
    v1, v2 = copies(db, user, year)
    pick = v1 if version == 1 else v2
    if pick is None:
        raise HTTPException(404, f"{year} has no {'classic' if version == 1 else 'new'} copy")
    for r in (v1, v2):
        if r is not None:
            r.live = False
    db.flush()  # one live copy per year: clear both before setting one
    pick.live = True
    db.flush()


def summary(db: Session, v2: BudgetYear) -> dict:
    """What the new copy holds, per category."""
    cats = {c.id: c for c in db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == v2.user_id))}
    per: dict[int, dict] = defaultdict(lambda: {"entries": 0, "spent": 0.0, "budget": 0.0, "annual": None})
    for e in db.scalars(select(Entry).where(Entry.budget_year_id == v2.id)):
        per[e.category_id]["entries"] += 1
        per[e.category_id]["spent"] += f(e.amount)
    for cb in db.scalars(select(CategoryMonthBudget).where(CategoryMonthBudget.budget_year_id == v2.id)):
        per[cb.category_id]["budget"] += f(cb.amount)
    for cy in db.scalars(select(CategoryYearBudget).where(CategoryYearBudget.budget_year_id == v2.id)):
        per[cy.category_id]["annual"] = f(cy.amount)
    rows = [
        {
            "category_id": cid, "name": cats[cid].name, "is_investment": cats[cid].is_investment,
            "new": cats[cid].migrated_for_year == v2.year,
            "archived": cats[cid].archived_at is not None,
            "entries": p["entries"], "spent": round(p["spent"], 2), "budget": round(p["budget"], 2),
            "annual": None if p["annual"] is None else round(p["annual"], 2),
        }
        for cid, p in per.items()
    ]
    rows.sort(key=lambda r: -r["entries"])
    incomes = db.scalars(select(IncomeEntry).where(IncomeEntry.budget_year_id == v2.id)).all()
    return {"categories": rows, "income_entries": len(incomes), "income": round(sum(f(i.amount) for i in incomes), 2)}
