"""Guard rails around budget years: a started year can't be created empty, sections and items
belong to one year at a time, and a new year carries over only what the user picks.
Uses in-memory SQLite + dependency overrides, like test_onboarding."""
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.deps import get_current_user
from app.main import app
from app.models import V2_FIRST_YEAR, BudgetYear, Category, Subcategory, Transaction, User
from app.services.budget_apply import apply_annual_budget
from app.services.rollup import annual_rollup
from app.services.year_catalog import add_to_year

THIS_YEAR = date.today().year
# Latest year still on the classic (v1) app; years from V2_FIRST_YEAR on are v2.
V1_YEAR = min(THIS_YEAR, V2_FIRST_YEAR - 1)


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, class_=Session)()
    user = User(email="t@test.local", display_name="T", currency="INR")
    session.add(user)
    session.commit()

    app.dependency_overrides[get_db] = lambda: (yield session)
    app.dependency_overrides[get_current_user] = lambda: user
    try:
        yield TestClient(app), session, user
    finally:
        app.dependency_overrides.clear()
        session.close()
        Base.metadata.drop_all(engine)


def _seed_year(db, user, year):
    by = BudgetYear(user_id=user.id, year=year)
    cat = Category(user_id=user.id, name="Bills", kind="spending", sort_order=0)
    db.add_all([by, cat])
    db.flush()
    sub = Subcategory(user_id=user.id, category_id=cat.id, name="Rent")
    db.add(sub)
    db.flush()
    add_to_year(db, by.id, subcategory_ids=[sub.id])
    apply_annual_budget(db, by.id, sub.id, 120000)
    db.add(Transaction(user_id=user.id, budget_year_id=by.id, subcategory_id=sub.id, txn_date=date(year, 1, 5), amount=10000))
    db.commit()
    return by, sub


def test_started_year_cannot_start_empty(client):
    tc, _, _ = client
    assert tc.post("/api/years", json={"year": V1_YEAR}).status_code == 400
    assert tc.post("/api/years", json={"year": V1_YEAR - 1}).status_code == 400
    assert tc.post("/api/years", json={"year": THIS_YEAR + 1}).status_code == 201


def test_copy_from_missing_year_is_rejected(client):
    tc, db, _ = client
    resp = tc.post("/api/years", json={"year": V1_YEAR, "copy_structure_from": 1999})
    assert resp.status_code == 404
    assert db.query(BudgetYear).count() == 0  # nothing half-created


def test_started_year_can_be_copied(client):
    tc, db, user = client
    _seed_year(db, user, V1_YEAR - 1)
    assert tc.post("/api/years", json={"year": V1_YEAR, "copy_structure_from": V1_YEAR - 1}).status_code == 201


def _ids(tc, path, year):
    return [r["id"] for r in tc.get(path, params={"year": year}).json()]


def test_items_added_in_new_year_stay_out_of_old_year(client):
    """The Dec 2026 bug: sections/items created in the next year showed up in the earlier one with zeros."""
    tc, db, user = client
    _, rent = _seed_year(db, user, 2025)
    assert tc.post("/api/years", json={"year": 2026, "copy_structure_from": 2025}).status_code == 201

    cat = tc.post("/api/categories", json={"year": 2026, "name": "Travel"}).json()
    trip = tc.post("/api/subcategories", json={"year": 2026, "category_id": cat["id"], "name": "Goa"}).json()

    assert trip["id"] in _ids(tc, "/api/subcategories", 2026)
    assert cat["id"] in _ids(tc, "/api/categories", 2026)
    assert _ids(tc, "/api/subcategories", 2025) == [rent.id]
    assert cat["id"] not in _ids(tc, "/api/categories", 2025)


def test_removing_item_in_one_year_keeps_it_in_the_other(client):
    """The other half of the bug: removing in one year also removed it from the next."""
    tc, db, user = client
    _seed_year(db, user, 2025)
    tc.post("/api/years", json={"year": 2026, "copy_structure_from": 2025})
    cat = tc.post("/api/categories", json={"year": 2025, "name": "Wants"}).json()
    item = tc.post("/api/subcategories", json={"year": 2025, "category_id": cat["id"], "name": "Gifts"}).json()
    tc.post("/api/subcategories", json={"year": 2026, "category_id": cat["id"], "name": "Trips"})
    add_to_year(db, db.query(BudgetYear).filter_by(year=2026).one().id, subcategory_ids=[item["id"]])
    db.commit()

    assert tc.delete(f"/api/subcategories/{item['id']}", params={"year": 2025}).status_code == 204
    assert item["id"] not in _ids(tc, "/api/subcategories", 2025)
    assert item["id"] in _ids(tc, "/api/subcategories", 2026)

    assert tc.delete(f"/api/categories/{cat['id']}", params={"year": 2025}).status_code == 204
    assert cat["id"] not in _ids(tc, "/api/categories", 2025)
    assert cat["id"] in _ids(tc, "/api/categories", 2026)


def test_item_with_transactions_cannot_be_removed_from_that_year(client):
    tc, db, user = client
    by, rent = _seed_year(db, user, 2025)
    resp = tc.delete(f"/api/subcategories/{rent.id}", params={"year": 2025})
    assert resp.status_code == 409
    assert _ids(tc, "/api/subcategories", 2025) == [rent.id]
    assert annual_rollup(db, by, user)["totals"]["spent"] == 10000.0


def test_new_year_carries_over_only_picked_items(client):
    tc, db, user = client
    _, rent = _seed_year(db, user, 2025)
    cat = tc.post("/api/categories", json={"year": 2025, "name": "Wants"}).json()
    gifts = tc.post("/api/subcategories", json={"year": 2025, "category_id": cat["id"], "name": "Gifts"}).json()

    resp = tc.post("/api/years", json={"year": 2026, "copy_structure_from": 2025, "subcategory_ids": [rent.id]})
    assert resp.status_code == 201
    assert _ids(tc, "/api/subcategories", 2026) == [rent.id]
    assert cat["id"] not in _ids(tc, "/api/categories", 2026)  # no items picked from it
    assert gifts["id"] in _ids(tc, "/api/subcategories", 2025)
    budget = tc.get("/api/years/2026/annual-budget").json()
    assert [(r["subcategory_id"], r["initial_annual"]) for r in budget] == [(rent.id, 120000.0)]


def test_fresh_year_starts_with_nothing(client):
    tc, db, user = client
    _seed_year(db, user, THIS_YEAR)
    assert tc.post("/api/years", json={"year": THIS_YEAR + 1}).status_code == 201
    assert _ids(tc, "/api/subcategories", THIS_YEAR + 1) == []
    assert _ids(tc, "/api/categories", THIS_YEAR + 1) == []


def test_v2_year_is_created_fresh_as_version_2(client):
    tc, db, user = client
    _seed_year(db, user, V2_FIRST_YEAR - 1)
    resp = tc.post("/api/years", json={"year": V2_FIRST_YEAR})
    assert resp.status_code == 201
    assert resp.json()["version"] == 2
    assert {y["year"]: y["version"] for y in tc.get("/api/years").json()} == {V2_FIRST_YEAR: 2, V2_FIRST_YEAR - 1: 1}


def test_v2_year_cannot_copy_v1_structure(client):
    tc, db, user = client
    _seed_year(db, user, V2_FIRST_YEAR - 1)
    resp = tc.post("/api/years", json={"year": V2_FIRST_YEAR, "copy_structure_from": V2_FIRST_YEAR - 1})
    assert resp.status_code == 400
    assert db.query(BudgetYear).filter_by(year=V2_FIRST_YEAR).count() == 0
