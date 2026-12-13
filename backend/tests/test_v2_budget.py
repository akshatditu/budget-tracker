"""v2 budget API: annual amounts, creating a month from a draft, editing amounts.
Uses 2030 so no month has closed yet (pool counts max(allocated, spent))."""
from datetime import date

from app.models import BudgetYear, Entry
from tests.v2_fixtures import client  # noqa: F401

Y = 2030


def _setup(tc, db, user):
    user.v2_defaults_seeded = True
    db.add(BudgetYear(user_id=user.id, year=Y, version=2))
    db.commit()
    fuel = tc.post("/api/v2/categories", json={"name": "Fuel", "icon": "fuel", "color": "orange"}).json()
    rent = tc.post("/api/v2/categories", json={"name": "Rent", "icon": "house", "color": "blue"}).json()
    sip = tc.post("/api/v2/categories", json={"name": "SIP", "icon": "savings", "color": "indigo", "is_investment": True}).json()
    return fuel, rent, sip


def _row(month, cid):
    return next(r for r in month["rows"] if r["category_id"] == cid)


def test_month_must_be_created_and_only_once(client):
    tc, db, user = client
    fuel, rent, _ = _setup(tc, db, user)
    m = tc.get(f"/api/v2/years/{Y}/months/1").json()
    assert m["created"] is False and _row(m, rent["id"])["amount"] is None

    body = {"rows": [{"category_id": rent["id"], "amount": 25000}, {"category_id": fuel["id"], "amount": 2000}]}
    created = tc.post(f"/api/v2/years/{Y}/months/1", json=body)
    assert created.status_code == 201
    assert created.json()["created"] is True and _row(created.json(), rent["id"])["amount"] == 25000
    assert tc.post(f"/api/v2/years/{Y}/months/1", json=body).status_code == 409


def test_editing_needs_created_month(client):
    tc, db, user = client
    _, rent, _ = _setup(tc, db, user)
    assert tc.put(f"/api/v2/years/{Y}/months/2/categories/{rent['id']}", json={"amount": 1}).status_code == 409
    tc.post(f"/api/v2/years/{Y}/months/2", json={"rows": []})
    m = tc.put(f"/api/v2/years/{Y}/months/2/categories/{rent['id']}", json={"amount": 24000}).json()
    assert _row(m, rent["id"])["amount"] == 24000
    m = tc.put(f"/api/v2/years/{Y}/months/2/categories/{rent['id']}", json={"amount": None}).json()
    assert _row(m, rent["id"])["amount"] is None


def test_add_categories_to_annual(client):
    tc, db, user = client
    fuel, rent, _ = _setup(tc, db, user)
    yv = tc.post(f"/api/v2/years/{Y}/annual", json={"category_ids": [fuel["id"], rent["id"], fuel["id"]]}).json()
    annual = {c["category_id"]: c["annual"] for c in yv["categories"]}
    assert annual[fuel["id"]] == 0 and annual[rent["id"]] == 0
    tc.put(f"/api/v2/years/{Y}/categories/{fuel['id']}/annual", json={"amount": 40000})
    # Adding again keeps the amount; removing takes it out of the annual budget.
    yv = tc.post(f"/api/v2/years/{Y}/annual", json={"category_ids": [fuel["id"]]}).json()
    assert next(c for c in yv["categories"] if c["category_id"] == fuel["id"])["annual"] == 40000
    yv = tc.put(f"/api/v2/years/{Y}/categories/{rent['id']}/annual", json={"amount": None}).json()
    assert next(c for c in yv["categories"] if c["category_id"] == rent["id"])["annual"] is None


def test_yearly_pool_and_slider_cap(client):
    tc, db, user = client
    fuel, rent, _ = _setup(tc, db, user)
    tc.put(f"/api/v2/years/{Y}/categories/{fuel['id']}/annual", json={"amount": 40000})
    tc.post(f"/api/v2/years/{Y}/months/1", json={"rows": [{"category_id": fuel["id"], "amount": 2000}]})
    by = db.query(BudgetYear).filter_by(year=Y).one()
    db.add(Entry(user_id=user.id, budget_year_id=by.id, category_id=fuel["id"], entry_date=date(Y, 1, 9), amount=5000))
    db.commit()

    feb = tc.get(f"/api/v2/years/{Y}/months/2").json()
    r = _row(feb, fuel["id"])
    assert (r["annual"], r["pool"], r["slider_max"]) == (40000, 35000, 35000)
    assert _row(feb, rent["id"])["pool"] is None


def test_year_view_separates_investments(client):
    tc, db, user = client
    fuel, rent, sip = _setup(tc, db, user)
    tc.post(f"/api/v2/years/{Y}/months/3", json={"rows": [
        {"category_id": rent["id"], "amount": 25000}, {"category_id": sip["id"], "amount": 10000},
    ]})
    by = db.query(BudgetYear).filter_by(year=Y).one()
    db.add_all([
        Entry(user_id=user.id, budget_year_id=by.id, category_id=rent["id"], entry_date=date(Y, 3, 1), amount=25000),
        Entry(user_id=user.id, budget_year_id=by.id, category_id=sip["id"], entry_date=date(Y, 3, 5), amount=10000),
    ])
    db.commit()
    yv = tc.get(f"/api/v2/years/{Y}/budget").json()
    mar = yv["months"][2]
    assert (mar["created"], mar["budget"], mar["spent"], mar["invested"]) == (True, 25000, 25000, 10000)
    assert yv["months"][0]["created"] is False
    rent_stats = next(c for c in yv["categories"] if c["category_id"] == rent["id"])
    assert rent_stats["budget_by_month"][2] == 25000 and rent_stats["spent_by_month"][2] == 25000
    assert sum(rent_stats["spent_by_month"]) == 25000


def test_classic_year_is_rejected(client):
    tc, db, user = client
    db.add(BudgetYear(user_id=user.id, year=2026, version=1))
    db.commit()
    assert tc.get("/api/v2/years/2026/budget").status_code == 400


def test_duplicate_rows_rejected(client):
    tc, db, user = client
    _, rent, _ = _setup(tc, db, user)
    body = {"rows": [{"category_id": rent["id"], "amount": 1}, {"category_id": rent["id"], "amount": 2}]}
    assert tc.post(f"/api/v2/years/{Y}/months/4", json=body).status_code == 400


def test_over_is_actual_and_forecast_is_separate(client):
    """PM review case: Groceries showed +18,808 on Home and 19,195 on Annual; the gap was
    December's unspent budget. `over` is actual; `projected` carries the forecast."""
    from app.services.v2_budget import year_view
    from app.services.v2_insights import month_insights

    tc, db, user = client
    fuel, rent, sip = _setup(tc, db, user)
    tc.put(f"/api/v2/years/{Y}/categories/{fuel['id']}/annual", json={"amount": 100000})
    tc.put(f"/api/v2/years/{Y}/categories/{sip['id']}/annual", json={"amount": 50000})
    for m in (11, 12):
        tc.post(f"/api/v2/years/{Y}/months/{m}", json={"rows": [
            {"category_id": fuel["id"], "amount": 9000}, {"category_id": sip["id"], "amount": 30000},
        ]})
    by = db.query(BudgetYear).filter_by(year=Y).one()
    db.add_all([
        Entry(user_id=user.id, budget_year_id=by.id, category_id=fuel["id"], entry_date=date(Y, 11, 5), amount=110000),
        Entry(user_id=user.id, budget_year_id=by.id, category_id=fuel["id"], entry_date=date(Y, 12, 5), amount=8613),
        Entry(user_id=user.id, budget_year_id=by.id, category_id=sip["id"], entry_date=date(Y, 11, 6), amount=40000),
        Entry(user_id=user.id, budget_year_id=by.id, category_id=sip["id"], entry_date=date(Y, 12, 6), amount=30000),
    ])
    db.commit()

    today = date(Y, 12, 13)
    yv = year_view(db, by, today)
    f_ = next(c for c in yv["categories"] if c["category_id"] == fuel["id"])
    assert f_["over"] == 18613  # spent 118,613 against 100,000
    assert f_["projected"] == 119000  # December's full 9,000 budget counted
    assert f_["projected"] - f_["annual"] - f_["over"] == 387  # the unspent December budget
    s_ = next(c for c in yv["categories"] if c["category_id"] == sip["id"])
    assert s_["is_investment"] and s_["over"] == 20000  # saved beyond plan (shown as "ahead")
    r_ = next(c for c in yv["categories"] if c["category_id"] == rent["id"])
    assert r_["over"] is None and r_["projected"] is None

    # Spending and savings never mix, and December counts.
    assert yv["totals"] == {"spending_plan": 100000, "spent": 118613, "savings_plan": 50000, "saved": 70000, "income": 0}

    # Home's "over for the year" reads the same figure.
    ins = month_insights(db, by, 12, today)
    pool_over = next(i for i in ins["insights"] if i["kind"] == "pool_over")
    assert pool_over["amount"] == f_["over"]
