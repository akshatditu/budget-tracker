"""v2 recurring: posting into v2 years only, unplanned posting, income, month pre-fill."""
from datetime import date

from app.models import BudgetYear, Entry, IncomeEntry, RecurringPayment
from app.services.v2_recurring import due_in_month, post_due
from tests.v2_fixtures import client  # noqa: F401

Y = 2030


def _setup(tc, db, user):
    db.add_all([BudgetYear(user_id=user.id, year=Y, version=2), BudgetYear(user_id=user.id, year=2026, version=1)])
    db.commit()
    return tc.post("/api/v2/categories", json={"name": "Fun", "icon": "movies", "color": "purple"}).json()


def _rec(db, user, **kw):
    fields = dict(kind="expense", name="Netflix", amount=649, frequency="monthly", start_date=date(Y, 1, 5))
    fields.update(kw)
    fields.setdefault("next_due_date", fields["start_date"])
    r = RecurringPayment(user_id=user.id, **fields)
    db.add(r)
    db.commit()
    return r


def test_expense_posts_into_category_even_when_month_not_created(client):
    tc, db, user = client
    fun = _setup(tc, db, user)
    r = _rec(db, user, category_id=fun["id"])
    assert post_due(db, user, date(Y, 3, 10)) == 3
    assert post_due(db, user, date(Y, 3, 10)) == 0  # idempotent
    assert r.next_due_date == date(Y, 4, 5)
    entries = tc.get(f"/api/v2/years/{Y}/entries").json()
    assert [(e["entry_date"], e["unplanned"], e["recurring"], e["note"]) for e in entries][0] == (f"{Y}-03-05", True, True, "Netflix")


def test_never_posts_into_classic_year_but_moves_on(client):
    tc, db, user = client
    fun = _setup(tc, db, user)
    db.add(BudgetYear(user_id=user.id, year=2027, version=2))
    db.commit()
    r = _rec(db, user, category_id=fun["id"], start_date=date(2026, 11, 5))
    assert post_due(db, user, date(2026, 12, 31)) == 0
    assert db.query(Entry).count() == 0
    assert r.next_due_date == date(2027, 1, 5)  # skipped Nov/Dec 2026, not stuck
    assert post_due(db, user, date(2027, 1, 10)) == 1


def test_income_posts_income_entries(client):
    tc, db, user = client
    _setup(tc, db, user)
    _rec(db, user, kind="income", name="Salary", amount=150000, start_date=date(Y, 1, 1))
    assert post_due(db, user, date(Y, 2, 1)) == 2
    assert [float(i.amount) for i in db.query(IncomeEntry).all()] == [150000, 150000]
    jan = tc.get(f"/api/v2/years/{Y}/budget").json()["months"][0]
    assert jan["income"] == 150000


def test_month_view_reports_recurring_due(client):
    tc, db, user = client
    fun = _setup(tc, db, user)
    _rec(db, user, category_id=fun["id"])
    _rec(db, user, category_id=fun["id"], name="Spotify", amount=119)
    _rec(db, user, category_id=fun["id"], name="Annual", amount=999, frequency="yearly", start_date=date(Y, 6, 1))
    assert sorted(due_in_month(db, user.id, Y, 2)[fun["id"]]) == [("Netflix", 649.0), ("Spotify", 119.0)]
    row = tc.get(f"/api/v2/years/{Y}/months/6").json()["rows"][0]
    assert row["recurring"] == 649 + 119 + 999 and len(row["recurring_names"]) == 3


def test_api_create_validates_category(client):
    tc, db, user = client
    fun = _setup(tc, db, user)
    base = {"name": "Netflix", "amount": 649, "frequency": "monthly", "start_date": f"{Y}-01-05"}
    assert tc.post("/api/v2/recurring", json=base).status_code == 400  # expense needs a category
    assert tc.post("/api/v2/recurring", json={**base, "kind": "income", "category_id": fun["id"]}).status_code == 400
    ok = tc.post("/api/v2/recurring", json={**base, "category_id": fun["id"]})
    assert ok.status_code == 201 and ok.json()["kind"] == "expense"
    assert tc.post("/api/v2/recurring/sync").json() == {"posted": 0}  # starts in the future, no backfill


def test_income_api(client):
    tc, db, user = client
    _setup(tc, db, user)
    e = tc.post(f"/api/v2/years/{Y}/income", json={"entry_date": f"{Y}-01-31", "source": "Freelance", "amount": 20000}).json()
    assert e["recurring"] is False
    assert tc.post(f"/api/v2/years/{Y}/income", json={"entry_date": f"{Y + 1}-01-01", "source": "X", "amount": 1}).status_code == 400
    assert tc.patch(f"/api/v2/years/{Y}/income/{e['id']}", json={"amount": 25000}).json()["amount"] == 25000
    assert len(tc.get(f"/api/v2/years/{Y}/income", params={"month": 1}).json()) == 1
    assert tc.delete(f"/api/v2/years/{Y}/income/{e['id']}").status_code == 204
