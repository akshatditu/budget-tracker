"""Guard rails around budget years: a started year can't be created empty, and archiving a
sub-item only hides it from the chosen year onward (earlier years keep their data).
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
from app.models import BudgetYear, Category, Subcategory, Transaction, User
from app.services.budget_apply import apply_annual_budget
from app.services.rollup import annual_rollup

THIS_YEAR = date.today().year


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
    apply_annual_budget(db, by.id, sub.id, 120000)
    db.add(Transaction(user_id=user.id, budget_year_id=by.id, subcategory_id=sub.id, txn_date=date(year, 1, 5), amount=10000))
    db.commit()
    return by, sub


def test_started_year_cannot_start_empty(client):
    tc, _, _ = client
    assert tc.post("/api/years", json={"year": THIS_YEAR}).status_code == 400
    assert tc.post("/api/years", json={"year": THIS_YEAR - 1}).status_code == 400
    assert tc.post("/api/years", json={"year": THIS_YEAR + 1}).status_code == 201


def test_copy_from_missing_year_is_rejected(client):
    tc, db, _ = client
    resp = tc.post("/api/years", json={"year": THIS_YEAR + 1, "copy_structure_from": 1999})
    assert resp.status_code == 404
    assert db.query(BudgetYear).count() == 0  # nothing half-created


def test_started_year_can_be_copied(client):
    tc, db, user = client
    _seed_year(db, user, THIS_YEAR - 1)
    assert tc.post("/api/years", json={"year": THIS_YEAR, "copy_structure_from": THIS_YEAR - 1}).status_code == 201


def test_archive_hides_item_only_from_that_year_on(client):
    tc, db, user = client
    by, sub = _seed_year(db, user, 2026)

    assert tc.delete(f"/api/subcategories/{sub.id}", params={"year": 2027}).status_code == 204

    ids = lambda y: [s["id"] for s in tc.get("/api/subcategories", params={"year": y}).json()]
    assert ids(2026) == [sub.id]
    assert ids(2027) == []
    assert [r["subcategory_id"] for r in tc.get("/api/years/2026/annual-budget").json()] == [sub.id]

    roll = annual_rollup(db, by, user)
    assert roll["totals"]["spent"] == 10000.0

    # Restoring clears the year so the item is active everywhere again.
    tc.patch(f"/api/subcategories/{sub.id}", json={"archived": False})
    db.refresh(sub)
    assert sub.archived_from_year is None
    assert ids(2027) == [sub.id]


def test_archive_without_year_hides_everywhere(client):
    tc, db, user = client
    _, sub = _seed_year(db, user, 2026)
    tc.delete(f"/api/subcategories/{sub.id}")
    assert tc.get("/api/subcategories", params={"year": 2026}).json() == []
