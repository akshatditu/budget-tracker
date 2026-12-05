"""Voice entry: IST date handling, draft checks, and the routes with OpenAI mocked."""
from datetime import date, datetime, timezone

import pytest

from app.core.config import settings
from app.models import BudgetYear
from app.routers import v2_voice
from app.services import voice_parse
from tests.v2_fixtures import client  # noqa: F401

Y = 2030
CATS = {"Groceries": 1, "Fuel": 2, "Others": 3}


# ---- service ----
def test_today_is_ist_not_utc(monkeypatch):
    # 20:00 UTC on 4 Dec is 01:30 IST on 5 Dec.
    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2030, 12, 4, 20, 0, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(voice_parse, "datetime", Frozen)
    assert voice_parse.today_ist() == date(2030, 12, 5)


def test_calendar_marks_today_and_yesterday():
    lines = voice_parse.calendar_lines(date(2030, 3, 4)).splitlines()
    assert lines[0] == "2030-03-04 Monday (today)"
    assert lines[1] == "2030-03-03 Sunday (yesterday)"
    assert len(lines) == voice_parse.CALENDAR_DAYS


def test_build_drafts_maps_and_checks():
    today = date(Y, 6, 10)
    raw = [
        {"amount": 300, "category": "groceries", "date": f"{Y}-06-09", "note": "sabzi"},
        {"amount": 450.555, "category": "Nope", "date": "garbage", "note": ""},
        {"amount": 0, "category": "Fuel", "date": f"{Y}-06-09", "note": ""},  # dropped
        {"amount": 100, "category": "Fuel", "date": f"{Y}-07-01", "note": ""},  # after today: kept
    ]
    drafts, warnings = voice_parse.build_drafts(raw, CATS, 3, today, Y)
    assert drafts == [
        {"amount": 300, "category_id": 1, "entry_date": date(Y, 6, 9), "note": "sabzi"},
        {"amount": 450.56, "category_id": 3, "entry_date": today, "note": None},
        {"amount": 100, "category_id": 2, "entry_date": date(Y, 7, 1), "note": None},
    ]
    assert warnings == []


def test_build_drafts_caps_and_clamps_year():
    today = date(Y, 1, 1)
    raw = [{"amount": 10, "category": "Fuel", "date": f"{Y - 1}-12-31", "note": ""}] * 7
    drafts, warnings = voice_parse.build_drafts(raw, CATS, 3, today, Y)
    assert len(drafts) == voice_parse.MAX_ENTRIES
    assert drafts[0]["entry_date"] == date(Y, 1, 1)
    assert len(warnings) == 1 and f"outside {Y}" in warnings[0]


def test_spoken_future_date_in_budget_year_is_kept():
    # Bug: "7th January 2027" said in Dec 2026 was moved to 1 Jan with a warning.
    drafts, warnings = voice_parse.build_drafts(
        [{"amount": 700, "category": "Others", "date": f"{Y}-01-07", "note": ""}], CATS, 3, date(Y - 1, 12, 5), Y
    )
    assert drafts[0]["entry_date"] == date(Y, 1, 7) and warnings == []


def test_prompt_states_budget_year_and_explicit_date_rule():
    prompt = voice_parse.user_prompt("700 on 7th January", ["Others"], date(Y - 1, 12, 5), Y)
    assert prompt.startswith(f"Budget year: {Y}")
    assert "use exactly that date, even if it is after today" in voice_parse.SYSTEM_PROMPT


def test_build_drafts_selected_year_ahead_of_today():
    # Logging into next year's budget from December: date moves to 1 Jan of that year.
    drafts, warnings = voice_parse.build_drafts(
        [{"amount": 50, "category": "Fuel", "date": f"{Y - 1}-12-05", "note": ""}], CATS, 3, date(Y - 1, 12, 5), Y
    )
    assert drafts[0]["entry_date"] == date(Y, 1, 1) and warnings


# ---- routes ----
@pytest.fixture
def voice(client, monkeypatch):  # noqa: F811
    tc, db, user = client
    db.add(BudgetYear(user_id=user.id, year=Y, version=2))
    db.commit()
    monkeypatch.setattr(settings, "openai_api_key", "test")
    monkeypatch.setattr(voice_parse, "today_ist", lambda: date(Y, 6, 10))
    v2_voice._calls.clear()
    return tc


def test_parse_text_returns_drafts(voice, monkeypatch):
    seen = {}

    def fake_extract(text, names, today, year):
        seen["names"] = names
        return [{"amount": 300, "category": "Others", "date": f"{Y}-06-09", "note": "misc"}]

    monkeypatch.setattr(voice_parse, "extract_entries", fake_extract)
    body = voice.post("/api/v2/voice/parse-text", json={"year": Y, "text": "300 misc kal"}).json()
    assert "Others" in seen["names"]  # default categories are seeded
    assert body["transcript"] == "300 misc kal"
    assert body["drafts"][0]["amount"] == 300 and body["drafts"][0]["entry_date"] == f"{Y}-06-09"


def test_parse_text_model_failure_degrades(voice, monkeypatch):
    monkeypatch.setattr(voice_parse, "extract_entries", lambda *a: None)
    body = voice.post("/api/v2/voice/parse-text", json={"year": Y, "text": "hello"}).json()
    assert body["drafts"] == [] and body["warnings"]


def test_parse_audio(voice, monkeypatch):
    monkeypatch.setattr(voice_parse, "transcribe", lambda *a: "50 petrol")
    monkeypatch.setattr(
        voice_parse, "extract_entries", lambda *a: [{"amount": 50, "category": "Others", "date": f"{Y}-06-10", "note": ""}]
    )
    resp = voice.post("/api/v2/voice/parse", data={"year": str(Y)}, files={"audio": ("v.webm", b"abc", "audio/webm")})
    assert resp.status_code == 200
    assert resp.json()["transcript"] == "50 petrol"


def test_parse_audio_too_big(voice):
    big = b"x" * (v2_voice.MAX_AUDIO_BYTES + 1)
    resp = voice.post("/api/v2/voice/parse", data={"year": str(Y)}, files={"audio": ("v.webm", big, "audio/webm")})
    assert resp.status_code == 413


def test_no_key_is_503(voice, monkeypatch):
    monkeypatch.setattr(settings, "openai_api_key", "")
    assert voice.post("/api/v2/voice/parse-text", json={"year": Y, "text": "x"}).status_code == 503


def test_rate_limit(voice, monkeypatch):
    monkeypatch.setattr(voice_parse, "extract_entries", lambda *a: [])
    codes = [voice.post("/api/v2/voice/parse-text", json={"year": Y, "text": "x"}).status_code for _ in range(11)]
    assert codes[:10] == [200] * 10 and codes[10] == 429
