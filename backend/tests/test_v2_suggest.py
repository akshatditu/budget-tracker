"""Category suggestions for Others: history first, the model only for the rest."""
from datetime import date
from unittest.mock import patch

from app.models import BudgetMonth, BudgetYear, Entry
from app.services import v2_suggest
from tests.v2_fixtures import client  # noqa: F401

Y = 2030


def _setup(tc, db, user):
    user.v2_defaults_seeded = True
    by = BudgetYear(user_id=user.id, year=Y, version=2)
    db.add(by)
    db.commit()
    db.add(BudgetMonth(user_id=user.id, budget_year_id=by.id, month=3))
    mk = lambda name, inv=False: tc.post("/api/v2/categories", json={"name": name, "icon": "tag", "color": "blue", "is_investment": inv}).json()["id"]
    return by, mk("Others"), mk("Eating out"), mk("Groceries"), mk("SIP", True)


def _e(db, user, by, cid, note, amt=100):
    db.add(Entry(user_id=user.id, budget_year_id=by.id, category_id=cid, entry_date=date(Y, 3, 5), amount=amt, note=note))


def test_history_then_model(client):
    tc, db, user = client
    by, others, eat, groc, sip = _setup(tc, db, user)
    _e(db, user, by, eat, "Swiggy dinner")
    _e(db, user, by, eat, "swiggy  dinner!")
    _e(db, user, by, groc, "Swiggy dinner")  # outvoted
    _e(db, user, by, sip, "zerodha")  # savings never suggested for spending
    _e(db, user, by, others, "Swiggy Dinner", 450)
    _e(db, user, by, others, "blinkit milk", 120)
    _e(db, user, by, others, "zerodha", 999)
    _e(db, user, by, others, "", 50)
    db.commit()

    with patch.object(v2_suggest.settings, "openai_api_key", "k"), \
         patch.object(v2_suggest, "_ask_model", return_value={"blinkit milk": "Groceries", "zerodha": "none"}) as ask:
        out = tc.get(f"/api/v2/years/{Y}/others").json()["entries"]
    by_note = {e["note"]: (e["category_id"], e["source"]) for e in out}
    assert by_note["Swiggy Dinner"] == (eat, "history")
    assert by_note["blinkit milk"] == (groc, "ai")
    assert by_note["zerodha"] == (None, None)
    assert by_note[""] == (None, None)
    # Only notes history couldn't place went to the model, and Others / savings aren't offered.
    notes, names = ask.call_args.args
    assert sorted(notes) == ["blinkit milk", "zerodha"] and "Others" not in names and "SIP" not in names

    one = tc.post("/api/v2/suggest-category", json={"note": "swiggy dinner"}).json()
    assert one == {"category_id": eat, "source": "history"}
    assert tc.post("/api/v2/suggest-category", json={"note": "random"}).json() == {"category_id": None, "source": None}


def test_tiny_notes_are_ignored(client):
    tc, db, user = client
    by, others, eat, groc, sip = _setup(tc, db, user)
    _e(db, user, by, groc, "x")
    _e(db, user, by, others, "x")
    db.commit()
    assert v2_suggest.suggest(db, user.id, ["x"], use_ai=False) == {}
