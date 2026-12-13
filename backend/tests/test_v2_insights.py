"""v2 Home insights: safe to spend, pace, comparisons with last month / the average,
upcoming recurring and the insight rules. Investments never count as spending."""
from datetime import date

from app.models import BudgetMonth, BudgetYear, CategoryMonthBudget, CategoryYearBudget, Entry, IncomeEntry, RecurringPayment
from app.services.v2_insights import month_insights
from tests.v2_fixtures import client  # noqa: F401

Y = 2030


def _setup(tc, db, user):
    user.v2_defaults_seeded = True
    by = BudgetYear(user_id=user.id, year=Y, version=2)
    db.add(by)
    db.commit()
    mk = lambda name, inv=False: tc.post("/api/v2/categories", json={"name": name, "icon": "tag", "color": "blue", "is_investment": inv}).json()["id"]
    return by, mk("Food"), mk("Fuel"), mk("Travel"), mk("SIP", True)


def _month(db, user, by, m, budgets):
    db.add(BudgetMonth(user_id=user.id, budget_year_id=by.id, month=m))
    for cid, amt in budgets.items():
        db.add(CategoryMonthBudget(user_id=user.id, budget_year_id=by.id, category_id=cid, month=m, amount=amt))


def _spend(db, user, by, cid, d, amt, rid=None):
    db.add(Entry(user_id=user.id, budget_year_id=by.id, category_id=cid, entry_date=d, amount=amt, recurring_id=rid))


def test_safe_to_spend_pace_and_comparisons(client):
    tc, db, user = client
    by, food, fuel, _, sip = _setup(tc, db, user)
    for m in (1, 2, 3):
        _month(db, user, by, m, {food: 10000, fuel: 3000, sip: 5000})
        _spend(db, user, by, food, date(Y, m, 5), 3000)
        _spend(db, user, by, food, date(Y, m, 25), 3000)  # after day 10: not "to date"
    _month(db, user, by, 4, {food: 10000, fuel: 3000, sip: 5000})
    _spend(db, user, by, food, date(Y, 4, 2), 4000)
    _spend(db, user, by, sip, date(Y, 4, 3), 5000)  # investment: never spending
    rec = RecurringPayment(user_id=user.id, kind="expense", name="Gym", category_id=fuel, amount=1500,
                           frequency="monthly", start_date=date(Y, 1, 20), next_due_date=date(Y, 4, 20))
    db.add(rec)
    db.commit()

    out = month_insights(db, by, 4, today=date(Y, 4, 10))
    assert out["is_current"] and out["day"] == 10
    assert out["spent"] == 4000 and out["invested"] == 5000 and out["budget"] == 13000
    assert [u["name"] for u in out["upcoming"]] == ["Gym"]
    safe = out["safe_to_spend"]
    assert safe["upcoming"] == 1500 and safe["left"] == 13000 - 4000 - 1500
    assert safe["days_left"] == 21 and round(safe["per_day"], 2) == round(7500 / 21, 2)
    assert len(out["pace"]["this_month"]) == 10 and out["pace"]["this_month"][-1] == 4000
    assert out["pace"]["last_month"][-1] == 6000  # March, whole month
    # Same days (1..10) of earlier months: 3000 each.
    assert out["compare"] == {"last_month": 3000, "average": 3000, "average_months": 3}
    food_row = next(r for r in out["categories"] if r["category_id"] == food)
    assert food_row["last_month"] == 3000 and food_row["average"] == 3000
    assert all(r["category_id"] != sip for r in out["categories"])
    kinds = {i["kind"] for i in out["insights"]}
    assert "above_usual" in kinds  # 4000 vs 3000 = +33%, +1000
    # With history, the projection adds what usually comes later (3000), not a straight line:
    # 4000 + 3000 = 7000 stays under the 10000 budget.
    assert "heading_over" not in kinds


def test_rules_over_unplanned_heading_over_and_pool(client):
    tc, db, user = client
    by, food, fuel, travel, _ = _setup(tc, db, user)
    db.add(CategoryYearBudget(user_id=user.id, budget_year_id=by.id, category_id=travel, amount=10000))
    _month(db, user, by, 2, {food: 5000, fuel: 2000})
    _spend(db, user, by, food, date(Y, 2, 3), 6000)  # over budget
    for d in (2, 4, 6):  # steady 1500 by day 7 of 28, no history -> straight line heads over
        _spend(db, user, by, fuel, date(Y, 2, d), 500)
    _spend(db, user, by, travel, date(Y, 2, 5), 8000)  # unplanned this month; 80% of annual pool by Feb
    _spend(db, user, by, food, date(Y, 2, 6), 100)
    db.commit()

    out = month_insights(db, by, 2, today=date(Y, 2, 7))
    got = {i["kind"]: i for i in out["insights"]}
    assert got["over_budget"]["category_id"] == food and got["over_budget"]["amount"] == 1100
    assert sum(i["kind"] == "heading_over" for i in out["insights"]) == 1  # Food's lump is over, not projected
    assert got["heading_over"]["category_id"] == fuel
    assert got["unplanned"]["amount"] == 8000 and got["unplanned"]["count"] == 1
    assert got["pool_burn"]["category_id"] == travel
    assert got["biggest"]["category_id"] == food  # Travel's lone entry is bigger but a one-off
    assert out["insights"][0]["tone"] == "bad"  # most important first
    assert out["compare"] == {"last_month": None, "average": None, "average_months": 0}  # no earlier months


def test_january_compares_with_last_years_december(client):
    tc, db, user = client
    by, food, _, _, _ = _setup(tc, db, user)
    prev = BudgetYear(user_id=user.id, year=Y - 1, version=2, live=True)
    db.add(prev)
    db.commit()
    _month(db, user, prev, 12, {food: 5000})
    _spend(db, user, prev, food, date(Y - 1, 12, 10), 2500)
    _month(db, user, by, 1, {food: 5000})
    db.commit()

    out = month_insights(db, by, 1, today=date(Y, 2, 15))  # January is finished
    assert not out["is_current"] and out["day"] == 31 and out["safe_to_spend"] is None
    assert out["compare"]["last_month"] == 2500 and out["compare"]["average_months"] == 1


def test_recurring_change_savings_and_future_month(client):
    tc, db, user = client
    by, food, fuel, _, _ = _setup(tc, db, user)
    rec = RecurringPayment(user_id=user.id, kind="expense", name="Netflix", category_id=fuel, amount=799,
                           frequency="monthly", start_date=date(Y, 1, 1), next_due_date=date(Y, 4, 1))
    db.add(rec)
    db.flush()
    for m, amt in ((1, 649), (2, 799)):
        _month(db, user, by, m, {food: 10000, fuel: 1000})
        _spend(db, user, by, fuel, date(Y, m, 1), amt, rid=rec.id)
        _spend(db, user, by, food, date(Y, m, 9), 4000 if m == 1 else 2000)
        db.add(IncomeEntry(user_id=user.id, budget_year_id=by.id, entry_date=date(Y, m, 1), source="Salary", amount=10000))
    db.commit()

    out = month_insights(db, by, 2, today=date(Y, 3, 5))
    got = {i["kind"]: i for i in out["insights"]}
    assert got["recurring_changed"]["amount"] == 799 and got["recurring_changed"]["previous"] == 649
    assert got["savings_up"]["pct"] > got["savings_up"]["previous"]

    future = month_insights(db, by, 6, today=date(Y, 3, 5))
    assert future["day"] == 0 and future["insights"] == [] and future["pace"]["this_month"] == []


def test_insights_endpoint(client):
    tc, db, user = client
    _setup(tc, db, user)
    r = tc.get(f"/api/v2/years/{Y}/insights/3")
    assert r.status_code == 200 and r.json()["month"] == 3
    assert tc.get(f"/api/v2/years/{Y}/insights/13").status_code == 422


def test_annual_pool_overspent_is_bad_news(client):
    tc, db, user = client
    by, _, _, travel, _ = _setup(tc, db, user)
    db.add(CategoryYearBudget(user_id=user.id, budget_year_id=by.id, category_id=travel, amount=10000))
    _month(db, user, by, 11, {})
    _spend(db, user, by, travel, date(Y, 11, 5), 12500)
    db.commit()
    got = {i["kind"]: i for i in month_insights(db, by, 11, today=date(Y, 11, 20))["insights"]}
    assert got["pool_over"]["amount"] == 2500 and got["pool_over"]["tone"] == "bad"
    assert "pool_burn" not in got


def test_pace_leaves_recurring_out_and_year_items_stay_on_this_month(client):
    """PM review: Rent and Insurance made December look 'ahead of pace', and the year's
    overage showed on January too."""
    tc, db, user = client
    by, food, fuel, travel, sip = _setup(tc, db, user)
    db.add(CategoryYearBudget(user_id=user.id, budget_year_id=by.id, category_id=food, amount=24000))
    _month(db, user, by, 1, {food: 2000, fuel: 25000})
    _month(db, user, by, 12, {food: 3000, fuel: 25000, sip: 50000})
    db.add(RecurringPayment(user_id=user.id, kind="expense", name="Rent", category_id=fuel, amount=25000,
                            frequency="monthly", start_date=date(Y, 1, 1), next_due_date=date(Y + 1, 1, 1)))
    db.add(RecurringPayment(user_id=user.id, kind="income", name="Salary", amount=60000,
                            frequency="monthly", start_date=date(Y, 1, 28), next_due_date=date(Y, 12, 28)))
    _spend(db, user, by, fuel, date(Y, 12, 1), 25000)
    _spend(db, user, by, food, date(Y, 1, 9), 30000)  # the year's food budget, blown in January
    _spend(db, user, by, food, date(Y, 12, 3), 500)
    db.add(IncomeEntry(user_id=user.id, budget_year_id=by.id, entry_date=date(Y, 12, 2), amount=10000, source="Bonus"))
    db.commit()

    dec = month_insights(db, by, 12, today=date(Y, 12, 13))
    assert dec["spent"] == 25500 and dec["budget"] == 28000
    # Without Rent on both sides: 500 spent of a 3,000 flexible budget.
    assert dec["flex"] == {"budget": 3000, "spent": 500}
    fuel_row = next(r for r in dec["categories"] if r["category_id"] == fuel)
    assert fuel_row["fixed"] == 25000 and fuel_row["fixed_to_date"] == 25000
    # The annual overage is a "year" item, shown on the month in progress.
    pool = next(i for i in dec["insights"] if i["kind"] == "pool_over")
    assert pool["scope"] == "year" and pool["amount"] == 30500 - 24000
    # Plan vs income: 28,000 + 50,000 planned against 10,000 logged + 60,000 salary still due.
    assert dec["plan"] == {"spending": 28000, "savings": 50000, "income": 70000}
    # Food's December budget is 1,000 above an even share (24,000 / 12).
    assert dec["above_share"] == 1000

    jan = month_insights(db, by, 1, today=date(Y, 12, 13))
    assert not jan["is_current"]
    assert all(i["scope"] == "month" for i in jan["insights"])  # no year figures on a finished month
    assert any(i["kind"] == "over_budget" for i in jan["insights"])
