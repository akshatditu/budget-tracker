"""v2 category library API."""
from datetime import date

from app.models import BudgetYear, Entry
from tests.v2_fixtures import client  # noqa: F401

FUEL = {"name": "Fuel", "icon": "fuel", "color": "orange", "mode": "yearly"}


def test_create_list_update(client):
    tc, _, _ = client
    created = tc.post("/api/v2/categories", json=FUEL)
    assert created.status_code == 201
    c = created.json()
    assert (c["mode"], c["is_investment"], c["archived"]) == ("yearly", False, False)
    tc.post("/api/v2/categories", json={"name": "Rent", "icon": "house", "color": "blue"})
    assert [x["name"] for x in tc.get("/api/v2/categories").json()] == ["Fuel", "Rent"]

    upd = tc.patch(f"/api/v2/categories/{c['id']}", json={"name": "Petrol", "is_investment": True})
    assert upd.json()["name"] == "Petrol" and upd.json()["is_investment"] is True


def test_duplicate_name_rejected_case_insensitive(client):
    tc, _, _ = client
    tc.post("/api/v2/categories", json=FUEL)
    assert tc.post("/api/v2/categories", json={**FUEL, "name": " fuel "}).status_code == 409


def test_bad_mode_rejected(client):
    tc, _, _ = client
    assert tc.post("/api/v2/categories", json={**FUEL, "mode": "weekly"}).status_code == 422


def test_unused_category_is_deleted(client):
    tc, _, _ = client
    c = tc.post("/api/v2/categories", json=FUEL).json()
    assert tc.delete(f"/api/v2/categories/{c['id']}").status_code == 204
    assert tc.get("/api/v2/categories", params={"include_archived": True}).json() == []


def test_used_category_is_archived_and_restorable(client):
    tc, db, user = client
    c = tc.post("/api/v2/categories", json=FUEL).json()
    by = BudgetYear(user_id=user.id, year=2027, version=2)
    db.add(by)
    db.flush()
    db.add(Entry(user_id=user.id, budget_year_id=by.id, category_id=c["id"], entry_date=date(2027, 1, 3), amount=500))
    db.commit()

    assert tc.delete(f"/api/v2/categories/{c['id']}").status_code == 204
    assert tc.get("/api/v2/categories").json() == []
    archived = tc.get("/api/v2/categories", params={"include_archived": True}).json()
    assert [(x["name"], x["archived"]) for x in archived] == [("Fuel", True)]
    # Archived names are free to reuse; restoring brings it back.
    assert tc.patch(f"/api/v2/categories/{c['id']}", json={"archived": False}).json()["archived"] is False


def test_other_users_category_is_404(client):
    tc, db, _ = client
    from app.models import BudgetCategory, User
    other = User(email="o@test.local", display_name="O", currency="INR")
    db.add(other)
    db.flush()
    theirs = BudgetCategory(user_id=other.id, name="X", icon="tag", color="gray")
    db.add(theirs)
    db.commit()
    assert tc.patch(f"/api/v2/categories/{theirs.id}", json={"name": "Y"}).status_code == 404
    assert tc.get("/api/v2/categories").json() == []
