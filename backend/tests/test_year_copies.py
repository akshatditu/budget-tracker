"""A year can hold a classic (v1) copy and a v2 copy side by side (2026 moving onto v2).
Classic routes read the v1 copy, v2 routes the v2 copy, and recurring items post only into
the live copy. Nothing about a year with a single copy changes."""
from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import BudgetYear, Category, Entry, Subcategory, Subscription, Transaction
from app.services.subscriptions import post_due as post_subscriptions
from tests.v2_fixtures import client  # noqa: F401

Y = 2026


def _two_copies(db, user, v2_live=False):
    """Classic 2026 with one transaction, plus a v2 copy with one entry."""
    v1 = BudgetYear(user_id=user.id, year=Y, version=1, live=not v2_live)
    v2 = BudgetYear(user_id=user.id, year=Y, version=2, live=v2_live)
    cat = Category(user_id=user.id, name="Needs")
    db.add_all([v1, v2, cat])
    db.flush()
    sub = Subcategory(user_id=user.id, category_id=cat.id, name="Groceries")
    db.add(sub)
    db.flush()
    db.add(Transaction(user_id=user.id, budget_year_id=v1.id, subcategory_id=sub.id, txn_date=date(Y, 3, 2), amount=500))
    db.commit()
    return v1, v2, sub


def test_classic_and_v2_routes_each_read_their_own_copy(client):
    tc, db, user = client
    v1, v2, _ = _two_copies(db, user)
    cat = tc.get("/api/v2/categories").json()[0]
    db.add(Entry(user_id=user.id, budget_year_id=v2.id, category_id=cat["id"], entry_date=date(Y, 3, 2), amount=700))
    db.commit()

    classic = tc.get(f"/api/years/{Y}/transactions").json()
    assert [t["amount"] for t in classic] == [500]
    assert [e["amount"] for e in tc.get(f"/api/v2/years/{Y}/entries").json()] == [700]
    # The v1 copy is still served whichever copy is live.
    v1.live, v2.live = False, True
    db.commit()
    assert [t["amount"] for t in tc.get(f"/api/years/{Y}/transactions").json()] == [500]


def test_year_list_shows_both_copies_and_get_returns_the_live_one(client):
    tc, db, user = client
    _two_copies(db, user)
    assert [(y["year"], y["version"], y["live"]) for y in tc.get("/api/years").json()] == [(Y, 1, True), (Y, 2, False)]
    assert tc.get(f"/api/years/{Y}").json()["version"] == 1


def test_single_copy_years_unchanged(client):
    tc, db, user = client
    db.add(BudgetYear(user_id=user.id, year=2027, version=2))
    db.commit()
    assert tc.get("/api/years/2027").json()["version"] == 2
    assert tc.get("/api/v2/years/2027/budget").status_code == 200
    assert tc.post("/api/years", json={"year": 2027}).status_code == 409


def test_only_one_live_copy_per_year(client):
    _, db, user = client
    db.add_all([BudgetYear(user_id=user.id, year=Y, version=1), BudgetYear(user_id=user.id, year=Y, version=2)])
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_subscriptions_post_only_into_live_classic_copy(client):
    _, db, user = client
    v1, v2, sub = _two_copies(db, user)
    s = Subscription(user_id=user.id, subcategory_id=sub.id, name="Milk", amount=60, frequency="monthly",
                     start_date=date(Y, 11, 1), next_due_date=date(Y, 11, 1))
    db.add(s)
    db.commit()
    assert post_subscriptions(db, user, date(Y, 11, 15)) == 1
    assert db.query(Transaction).filter_by(budget_year_id=v1.id).count() == 2

    # After switching 2026 to its v2 copy, classic subscriptions stop posting into 2026.
    v1.live, v2.live = False, True
    db.commit()
    assert post_subscriptions(db, user, date(Y, 12, 15)) == 0
    assert db.query(Transaction).count() == 2
