"""Voice expense entry: speech -> transcript -> draft entries for the Add spending sheet.

Two OpenAI calls, both plain ``httpx``:
1. ``transcribe`` sends the recorded clip to the transcription endpoint.
2. ``extract_entries`` asks a chat model for strict JSON: a list of
   ``{amount, category, date, note}``. ``category`` is an enum of the user's own
   category names, and the prompt carries a calendar of the last two weeks in IST so
   relative dates ("kal", "last Friday") are a lookup, not arithmetic.

``build_drafts`` then checks every field on the server. Nothing here writes to the
database; the user confirms each draft in the sheet.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.core.config import settings

log = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")
OPENAI = "https://api.openai.com/v1"
MAX_ENTRIES = 5
CALENDAR_DAYS = 14

SYSTEM_PROMPT = (
    "You turn a short spoken note about spending into expense entries for an Indian personal "
    "budget app. The note may be English, Hindi or Hinglish. Return one entry per expense "
    "mentioned (usually one, at most 5). Rules:\n"
    "- amount: rupees as a number. Understand '300', '2.5k' (2500), 'teen sau' (300), "
    "'dedh hazaar' (1500), 'dhai sau' (250), 'ek lakh' (100000). Ignore 'rupees', 'rs', 'ka', 'ke'.\n"
    "- category: pick the closest of the user's categories by meaning, in any language "
    "(sabzi/kirana/doodh -> groceries; petrol/diesel -> fuel; Swiggy/Zomato -> food or eating out; "
    "Uber/Ola/auto/metro -> travel or transport). If nothing fits, use the category named Others "
    "if it exists.\n"
    "- date: YYYY-MM-DD. If the note says a full date with a year ('7th January 2027'), use "
    "exactly that date, even if it is after today. A day and month without a year ('7th "
    "January') is in the budget year given. Relative words come from the calendar: 'kal' "
    "means yesterday and 'parso' the day before yesterday. A bare day number ('on the 3rd') "
    "is the latest past date with that day. No date mentioned means today.\n"
    "- note: 1-4 words saying what it was for, in the user's words (e.g. 'sabzi', 'petrol'). "
    "Empty string if nothing beyond the category.\n"
    "If the text has no expense with an amount, return an empty list."
)


def today_ist() -> date:
    """Today in India. The server runs in UTC, which is still 'yesterday' before 05:30 IST."""
    return datetime.now(IST).date()


def calendar_lines(today: date) -> str:
    lines = []
    for i in range(CALENDAR_DAYS):
        d = today - timedelta(days=i)
        tag = " (today)" if i == 0 else " (yesterday)" if i == 1 else ""
        lines.append(f"{d.isoformat()} {d:%A}{tag}")
    return "\n".join(lines)


def _schema(names: list[str]) -> dict:
    entry = {
        "type": "object",
        "properties": {
            "amount": {"type": "number"},
            "category": {"type": "string", "enum": names},
            "date": {"type": "string"},
            "note": {"type": "string"},
        },
        "required": ["amount", "category", "date", "note"],
        "additionalProperties": False,
    }
    return {
        "type": "object",
        "properties": {"entries": {"type": "array", "items": entry}},
        "required": ["entries"],
        "additionalProperties": False,
    }


def _headers() -> dict:
    return {"Authorization": f"Bearer {settings.openai_api_key}"}


def transcribe(audio: bytes, filename: str, content_type: str, category_names: list[str]) -> str | None:
    """Speech to text. Returns None on any failure so the caller can degrade gracefully."""
    try:
        resp = httpx.post(
            f"{OPENAI}/audio/transcriptions",
            headers=_headers(),
            data={
                "model": settings.openai_model_transcribe,
                "prompt": "Spoken expense note in English, Hindi or Hinglish, amounts in rupees. "
                "Categories: " + ", ".join(category_names),
            },
            files={"file": (filename, audio, content_type)},
            timeout=20.0,
        )
        resp.raise_for_status()
        return (resp.json().get("text") or "").strip()
    except Exception:
        log.warning("Voice transcription failed", exc_info=True)
        return None


def user_prompt(text: str, category_names: list[str], today: date, year: int) -> str:
    return (
        f"Budget year: {year}\n\n"
        f"Calendar (newest first):\n{calendar_lines(today)}\n\n"
        f"User's categories: {', '.join(category_names)}\n\n"
        f"Spoken note: {text}"
    )


def extract_entries(text: str, category_names: list[str], today: date, year: int) -> list[dict] | None:
    """Text to raw entries (unchecked). Returns None on any failure."""
    body = {
        "model": settings.openai_model_voice,
        "reasoning_effort": "none",
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt(text, category_names, today, year)},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "expense_entries", "strict": True, "schema": _schema(category_names)},
        },
    }
    try:
        resp = httpx.post(f"{OPENAI}/chat/completions", json=body, headers=_headers(), timeout=15.0)
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        entries = json.loads(content)["entries"]
        return entries if isinstance(entries, list) else None
    except Exception:
        log.warning("Voice entry extraction failed", exc_info=True)
        return None


def _clamp_to_year(d: date, year: int) -> date:
    return min(max(d, date(year, 1, 1)), date(year, 12, 31))


def build_drafts(
    raw: list[dict], categories: dict[str, int], fallback_id: int, today: date, year: int
) -> tuple[list[dict], list[str]]:
    """Check the model's output: drop entries without a positive amount, map category
    names to ids (unknown -> fallback), keep dates inside ``year``. A date after today is
    kept: the user may log ahead into next year's budget by saying the date."""
    drafts: list[dict] = []
    warnings: list[str] = []
    by_lower = {name.lower(): cid for name, cid in categories.items()}
    for item in raw[:MAX_ENTRIES]:
        try:
            amount = round(float(item.get("amount") or 0), 2)
        except (TypeError, ValueError):
            amount = 0.0
        if amount <= 0:
            continue
        category_id = by_lower.get(str(item.get("category", "")).strip().lower(), fallback_id)
        try:
            d = date.fromisoformat(str(item.get("date", "")))
        except ValueError:
            d = today
        if d.year != year:
            clamped = _clamp_to_year(d, year)
            msg = f"{d:%d %b %Y} is outside {year}, so the date is set to {clamped:%d %b}. Change it if needed."
            if msg not in warnings:
                warnings.append(msg)
            d = clamped
        note = (str(item.get("note") or "").strip() or None)
        drafts.append({"amount": amount, "category_id": category_id, "entry_date": d, "note": note and note[:255]})
    return drafts, warnings
