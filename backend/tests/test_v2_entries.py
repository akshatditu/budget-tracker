"""v2 ledger: month gate, unplanned flag, edits, scoping."""
from app.models import BudgetYear
from tests.v2_fixtures import client  # noqa: F401

Y = 2030


def _setup(tc, db, user):
    db.add(BudgetYear(user_id=user.id, year=Y, version=2))
    db.commit()
    rent = tc.post("/api/v2/categories", json={"name": "Rent", "icon": "house", "color": "blue"}).json()
    fun = tc.post("/api/v2/categories", json={"name": "Fun", "icon": "movies", "color": "purple"}).json()
    tc.post(f"/api/v2/years/{Y}/months/1", json={"rows": [{"category_id": rent["id"], "amount": 25000}]})
    return rent, fun


def test_logging_needs_created_month(client):
    tc, db, user = client
    rent, _ = _setup(tc, db, user)
    resp = tc.post(f"/api/v2/years/{Y}/entries", json={"category_id": rent["id"], "entry_date": f"{Y}-02-03", "amount": 100})
    assert resp.status_code == 409
    assert "Plan February first" in resp.json()["detail"]


def test_unplanned_flag(client):
    tc, db, user = client
    rent, fun = _setup(tc, db, user)
    planned = tc.post(f"/api/v2/years/{Y}/entries", json={"category_id": rent["id"], "entry_date": f"{Y}-01-01", "amount": 25000}).json()
    unplanned = tc.post(f"/api/v2/years/{Y}/entries", json={"category_id": fun["id"], "entry_date": f"{Y}-01-05", "amount": 900, "note": "movie"}).json()
    assert planned["unplanned"] is False and unplanned["unplanned"] is True
    # Budgeting the category clears the flag.
    tc.put(f"/api/v2/years/{Y}/months/1/categories/{fun['id']}", json={"amount": 1000})
    listed = tc.get(f"/api/v2/years/{Y}/entries", params={"month": 1}).json()
    assert [(e["note"], e["unplanned"]) for e in listed] == [("movie", False), (None, False)]
    month = tc.get(f"/api/v2/years/{Y}/months/1").json()
    assert next(r for r in month["rows"] if r["category_id"] == fun["id"])["spent"] == 900


def test_date_outside_year_rejected(client):
    tc, db, user = client
    rent, _ = _setup(tc, db, user)
    resp = tc.post(f"/api/v2/years/{Y}/entries", json={"category_id": rent["id"], "entry_date": f"{Y + 1}-01-01", "amount": 1})
    assert resp.status_code == 400


def test_edit_and_delete(client):
    tc, db, user = client
    rent, fun = _setup(tc, db, user)
    e = tc.post(f"/api/v2/years/{Y}/entries", json={"category_id": rent["id"], "entry_date": f"{Y}-01-01", "amount": 100}).json()
    upd = tc.patch(f"/api/v2/years/{Y}/entries/{e['id']}", json={"amount": 150, "category_id": fun["id"]}).json()
    assert (upd["amount"], upd["category_id"], upd["unplanned"]) == (150, fun["id"], True)
    assert tc.patch(f"/api/v2/years/{Y}/entries/{e['id']}", json={"entry_date": f"{Y}-03-01"}).status_code == 409
    assert tc.delete(f"/api/v2/years/{Y}/entries/{e['id']}").status_code == 204
    assert tc.get(f"/api/v2/years/{Y}/entries").json() == []
