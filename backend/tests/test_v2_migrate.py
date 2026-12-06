"""Moving a classic year onto v2: the classic rows are never changed, every transaction,
income row and month budget is copied once with matching totals, roll back removes
exactly what the copy added, and only one copy is live."""
from datetime import date

from app.models import (
    AnnualBudget, BudgetCategory, BudgetYear, Category, Entry, Income, IncomeEntry, MonthlyBudget,
    RecurringPayment, Subcategory, Transaction,
)
from app.services.year_catalog import add_to_year
from tests.v2_fixtures import client  # noqa: F401

Y = 2026


def _classic(db, user):
    """Classic 2026: Needs (Grocery, Swiggy/Zomato, Dog Treats) and Investments (SIPs, Car)."""
    v1 = BudgetYear(user_id=user.id, year=Y, version=1)
    needs = Category(user_id=user.id, name="Needs", kind="spending")
    inv = Category(user_id=user.id, name="Investments", kind="investment")
    db.add_all([v1, needs, inv])
    db.flush()
    subs = {n: Subcategory(user_id=user.id, category_id=c.id, name=n) for n, c in
            [("Grocery", needs), ("Swiggy/Zomato", needs), ("Dog Treats", needs), ("SIPs", inv), ("Car", inv)]}
    db.add_all(subs.values())
    db.flush()
    add_to_year(db, v1.id, subcategory_ids=[s.id for s in subs.values()])
    for m in (1, 2):
        db.add(MonthlyBudget(budget_year_id=v1.id, subcategory_id=subs["Grocery"].id, month=m, initial_amount=8000, revised_amount=9000))
        db.add(MonthlyBudget(budget_year_id=v1.id, subcategory_id=subs["Swiggy/Zomato"].id, month=m, initial_amount=2000, revised_amount=1500))
    db.add(AnnualBudget(budget_year_id=v1.id, subcategory_id=subs["Car"].id, initial_amount=120000))
    for d, s, amt, note in [
        (date(Y, 1, 3), "Grocery", 1234.5, "veg"),
        (date(Y, 1, 9), "Swiggy/Zomato", 450, None),
        (date(Y, 2, 1), "Dog Treats", 300, "chews"),
        (date(Y, 2, 5), "SIPs", 10000, None),
        (date(Y, 2, 6), "Car", 5000, None),
    ]:
        db.add(Transaction(user_id=user.id, budget_year_id=v1.id, subcategory_id=subs[s].id, txn_date=d, amount=amt, note=note))
    db.add(Income(user_id=user.id, budget_year_id=v1.id, month=1, source="Salary", amount=150000, income_date=date(Y, 1, 31)))
    db.add(Income(user_id=user.id, budget_year_id=v1.id, month=2, source="Bonus", amount=20000))
    db.commit()
    return v1, subs


def _sheet(tc):
    return tc.get(f"/api/v2/migrate/{Y}").json()


def _rows(sheet, **overrides):
    rows = []
    for r in sheet["proposal"]:
        row = {"subcategory_id": r["subcategory_id"], "category_id": r["category_id"], "new_name": r["new_name"],
               "is_investment": r["is_investment"], "archived": False}
        row.update(overrides.get(r["item"], {}))
        rows.append(row)
    return {"rows": rows}


def _snapshot(db, v1):
    return sorted((t.id, t.txn_date, float(t.amount), t.note, t.subcategory_id) for t in db.query(Transaction).filter_by(budget_year_id=v1.id))


def test_proposal_suggests_existing_categories_and_new_names(client):
    tc, db, user = client
    _classic(db, user)
    by_item = {r["item"]: r for r in _sheet(tc)["proposal"]}
    cats = {c["id"]: c["name"] for c in tc.get("/api/v2/categories").json()}
    assert cats[by_item["Grocery"]["category_id"]] == "Groceries"
    assert cats[by_item["Swiggy/Zomato"]["category_id"]] == "Eating out"
    assert cats[by_item["SIPs"]["category_id"]] == "Investments"
    assert by_item["Dog Treats"] == {**by_item["Dog Treats"], "category_id": None, "new_name": "Dog Treats", "txns": 1}
    assert by_item["Car"]["is_investment"] is True and by_item["Car"]["new_name"] == "Car"


def test_dry_run_matches_and_leaves_nothing_behind(client):
    tc, db, user = client
    _classic(db, user)
    sheet = _sheet(tc)
    n_cats = db.query(BudgetCategory).count()
    res = tc.post(f"/api/v2/migrate/{Y}/dry-run", json=_rows(sheet)).json()
    assert res["verify"]["ok"], res["verify"]["problems"]
    assert db.query(BudgetYear).filter_by(year=Y).count() == 1
    assert db.query(Entry).count() == 0 and db.query(BudgetCategory).count() == n_cats


def test_run_copies_everything_and_leaves_classic_untouched(client):
    tc, db, user = client
    v1, subs = _classic(db, user)
    before = _snapshot(db, v1)
    res = tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc), **{"Car": {"archived": True}}))
    assert res.status_code == 200, res.text
    v = res.json()["verify"]
    assert v["ok"] and {c["label"]: (c["classic"], c["new"]) for c in v["checks"]} == {
        "Transactions copied": (5, 5), "Income entries copied": (2, 2), "Total spent": (1984.5, 1984.5),
        "Total invested": (15000, 15000), "Total budget (Revised)": (21000, 21000), "Total income": (170000, 170000),
    }
    assert _snapshot(db, v1) == before
    assert db.get(BudgetYear, v1.id).live is True

    v2 = db.query(BudgetYear).filter_by(year=Y, version=2).one()
    assert v2.live is False
    notes = {(e.entry_date, e.note) for e in db.query(Entry).filter_by(budget_year_id=v2.id)}
    assert (date(Y, 1, 3), "Grocery · veg") in notes and (date(Y, 2, 1), "chews") in notes  # same name: no prefix
    assert {i.entry_date for i in db.query(IncomeEntry)} == {date(Y, 1, 31), date(Y, 2, 1)}
    car = db.query(BudgetCategory).filter_by(name="Car").one()
    assert car.is_investment and car.archived_at is not None and car.migrated_for_year == Y

    # The new copy is served by the v2 screens; the classic one still by the classic screens.
    assert len(tc.get(f"/api/v2/years/{Y}/entries").json()) == 5
    assert len(tc.get(f"/api/years/{Y}/transactions").json()) == 5
    assert tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc))).status_code == 409


def test_merging_items_sums_budgets_and_prefixes_notes(client):
    tc, db, user = client
    _classic(db, user)
    sheet = _sheet(tc)
    groceries = next(r["category_id"] for r in sheet["proposal"] if r["item"] == "Grocery")
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(sheet, **{"Swiggy/Zomato": {"category_id": groceries, "new_name": None}}))
    jan = tc.get(f"/api/v2/years/{Y}/months/1").json()
    row = next(r for r in jan["rows"] if r["category_id"] == groceries)
    assert row["amount"] == 10500 and row["spent"] == 1684.5


def test_verify_flags_a_changed_copy(client):
    tc, db, user = client
    _classic(db, user)
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc)))
    e = db.query(Entry).filter(Entry.source_transaction_id.isnot(None)).first()
    e.amount = 1
    db.commit()
    v = tc.get(f"/api/v2/migrate/{Y}/verify").json()["verify"]
    assert not v["ok"] and any("was copied as" in p for p in v["problems"])


def test_rollback_removes_the_copy_and_only_its_unused_categories(client):
    tc, db, user = client
    v1, _ = _classic(db, user)
    before = _snapshot(db, v1)
    sheet = _sheet(tc)
    n_cats = db.query(BudgetCategory).count()
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(sheet))
    tc.post(f"/api/v2/migrate/{Y}/live", json={"version": 2})
    # A recurring payment set up on a migrated category keeps that category alive.
    car = db.query(BudgetCategory).filter_by(name="Car").one()
    db.add(RecurringPayment(user_id=user.id, name="Car fund", category_id=car.id, amount=5000, frequency="monthly",
                            start_date=date(2027, 1, 1), next_due_date=date(2027, 1, 1)))
    db.commit()

    res = tc.post(f"/api/v2/migrate/{Y}/rollback").json()
    assert res == {"year": Y, "has_classic": True, "has_new": False, "live_version": 1}
    assert db.query(Entry).count() == 0 and db.query(IncomeEntry).count() == 0
    assert [c.name for c in db.query(BudgetCategory).filter(BudgetCategory.migrated_for_year == Y)] == ["Car"]
    assert db.query(BudgetCategory).count() == n_cats + 1
    assert _snapshot(db, v1) == before and db.get(BudgetYear, v1.id).live is True

    # Re-sync = roll back + run again.
    assert tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc))).status_code == 200


def test_switching_live_copy(client):
    tc, db, user = client
    _classic(db, user)
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc)))
    assert tc.post(f"/api/v2/migrate/{Y}/live", json={"version": 2}).json()["live_version"] == 2
    assert tc.get(f"/api/years/{Y}").json()["version"] == 2
    assert tc.post(f"/api/v2/migrate/{Y}/live", json={"version": 1}).json()["live_version"] == 1


def test_unmapped_item_is_refused_and_v2_years_are_refused(client):
    tc, db, user = client
    _classic(db, user)
    rows = _rows(_sheet(tc))
    rows["rows"].pop()
    assert tc.post(f"/api/v2/migrate/{Y}/run", json=rows).status_code == 400
    assert db.query(BudgetYear).filter_by(year=Y).count() == 1
    assert tc.get("/api/v2/migrate/2027").status_code == 400


def test_other_users_classic_year_is_not_visible(client):
    tc, db, user = client
    from app.models import User
    other = User(email="o@test.local", display_name="O", currency="INR")
    db.add(other)
    db.commit()
    db.add(BudgetYear(user_id=other.id, year=Y, version=1))
    db.commit()
    s = _sheet(tc)
    assert s["has_classic"] is False and s["proposal"] == []


def test_catch_up_copies_only_new_classic_rows_and_keeps_new_entries(client):
    tc, db, user = client
    v1, subs = _classic(db, user)
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc), **{"Car": {"archived": True}}))
    v2 = db.query(BudgetYear).filter_by(year=Y, version=2).one()
    groceries = db.query(BudgetCategory).filter_by(name="Groceries").one()
    # Logged straight into new 2026, plus late classic spending (one on an archived "2026 only" category).
    db.add(Entry(user_id=user.id, budget_year_id=v2.id, category_id=groceries.id, entry_date=date(Y, 12, 1), amount=99))
    db.add(Transaction(user_id=user.id, budget_year_id=v1.id, subcategory_id=subs["Grocery"].id, txn_date=date(Y, 12, 2), amount=700))
    db.add(Transaction(user_id=user.id, budget_year_id=v1.id, subcategory_id=subs["Car"].id, txn_date=date(Y, 12, 3), amount=5000))
    db.add(Income(user_id=user.id, budget_year_id=v1.id, month=12, source="Salary", amount=150000))
    db.commit()
    assert not tc.get(f"/api/v2/migrate/{Y}/verify").json()["verify"]["ok"]

    assert tc.post(f"/api/v2/migrate/{Y}/catch-up", json={"rows": []}).json() == {"entries": 2, "incomes": 1}
    assert tc.post(f"/api/v2/migrate/{Y}/catch-up", json={"rows": []}).json() == {"entries": 0, "incomes": 0}
    v = tc.get(f"/api/v2/migrate/{Y}/verify").json()["verify"]
    assert v["ok"] and v["logged_in_new"] == 1
    assert db.query(BudgetCategory).filter_by(name="Car").count() == 1  # reused, not duplicated


def test_export_has_every_classic_row(client):
    tc, db, user = client
    _classic(db, user)
    res = tc.get(f"/api/v2/migrate/{Y}/export.csv")
    assert res.headers["content-type"].startswith("text/csv")
    lines = res.text.strip().splitlines()
    kinds = [l.split(",")[0] for l in lines[1:]]
    assert (kinds.count("transaction"), kinds.count("month_budget"), kinds.count("annual_budget"), kinds.count("income")) == (5, 4, 1, 2)
    assert "transaction,Needs,Grocery,1,2026-01-03,1234.5,,,,veg" in lines


def test_delete_classic_is_guarded_and_removes_only_that_copy(client):
    tc, db, user = client
    v1, subs = _classic(db, user)
    from app.models import User
    other = User(email="o@test.local", display_name="O", currency="INR")
    db.add(other)
    db.commit()
    other_year = BudgetYear(user_id=other.id, year=Y, version=1)
    db.add(other_year)
    db.commit()
    tc.post(f"/api/v2/migrate/{Y}/run", json=_rows(_sheet(tc)))
    ok = {"confirm": f"delete classic {Y}"}

    assert tc.post(f"/api/v2/migrate/{Y}/delete-classic", json=ok).status_code == 400  # new copy not live yet
    tc.post(f"/api/v2/migrate/{Y}/live", json={"version": 2})
    assert tc.post(f"/api/v2/migrate/{Y}/delete-classic", json={"confirm": "yes"}).status_code == 400
    db.add(Transaction(user_id=user.id, budget_year_id=v1.id, subcategory_id=subs["Grocery"].id, txn_date=date(Y, 12, 2), amount=700))
    db.commit()
    assert tc.post(f"/api/v2/migrate/{Y}/delete-classic", json=ok).status_code == 409  # not caught up
    tc.post(f"/api/v2/migrate/{Y}/catch-up", json={"rows": []})

    res = tc.post(f"/api/v2/migrate/{Y}/delete-classic", json=ok)
    assert res.json() == {"year": Y, "has_classic": False, "has_new": True, "live_version": 2}
    assert db.query(Transaction).count() == 0 and db.query(MonthlyBudget).count() == 0 and db.query(Income).count() == 0
    assert db.query(Entry).count() == 6 and db.query(Subcategory).count() == 5  # items kept
    assert db.get(BudgetYear, other_year.id) is not None
    assert [(y["year"], y["version"]) for y in tc.get("/api/years").json()] == [(Y, 2)]
    assert len(tc.get(f"/api/v2/years/{Y}/entries").json()) == 6
