"""Category suggestions for spending filed under Others, from its note.

History first: if the user has filed the same note (normalised) under a real category
before, suggest the category they used most. Only notes history can't place go to the
voice-entry chat model, in one batched call constrained to the user's category names.
Nothing here writes; the user confirms each move."""
from __future__ import annotations

import json
import logging
import re
from collections import Counter, defaultdict

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import BudgetCategory, Entry
from app.services.voice_parse import OPENAI, _headers

log = logging.getLogger(__name__)

MAX_AI_NOTES = 60  # one call; the rest stay unsuggested until the next look
MIN_NOTE = 3  # "x", "ok" and the like say nothing about a category

SYSTEM_PROMPT = (
    "You sort short expense notes from an Indian personal budget app into the user's own "
    "categories. Notes may be English, Hindi or Hinglish, brand names (Swiggy, Zomato, Blinkit, "
    "Uber, Amazon, Netflix) or shorthand. For each note pick the closest category by meaning. "
    "Use 'none' when no category clearly fits; never guess a savings category for spending."
)


def norm(note: str | None) -> str:
    """'Swiggy - dinner 12/3' -> 'swiggy dinner'."""
    return " ".join(re.sub(r"[^a-zऀ-ॿ ]+", " ", (note or "").lower()).split())


def is_others(cat: BudgetCategory) -> bool:
    return cat.name.strip().lower() == "others"


def _history(db: Session, user_id: int, skip: set[int]) -> dict[str, int]:
    """normalised note -> the category it was filed under most often (Others excluded)."""
    counts: dict[str, Counter] = defaultdict(Counter)
    for cid, note in db.execute(select(Entry.category_id, Entry.note).where(Entry.user_id == user_id)):
        key = norm(note)
        if len(key) >= MIN_NOTE and cid not in skip:
            counts[key][cid] += 1
    return {k: c.most_common(1)[0][0] for k, c in counts.items()}


def _ask_model(notes: list[str], names: list[str]) -> dict[str, str]:
    """note -> category name (or 'none'). Empty on any failure."""
    schema = {
        "type": "object",
        "properties": {"items": {"type": "array", "items": {
            "type": "object",
            "properties": {"note": {"type": "string"}, "category": {"type": "string", "enum": names + ["none"]}},
            "required": ["note", "category"], "additionalProperties": False,
        }}},
        "required": ["items"], "additionalProperties": False,
    }
    body = {
        "model": settings.openai_model_voice,
        "reasoning_effort": "none",
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Categories: {', '.join(names)}\n\nNotes:\n" + "\n".join(notes)},
        ],
        "response_format": {"type": "json_schema", "json_schema": {"name": "suggestions", "strict": True, "schema": schema}},
    }
    try:
        resp = httpx.post(f"{OPENAI}/chat/completions", json=body, headers=_headers(), timeout=20.0)
        resp.raise_for_status()
        items = json.loads(resp.json()["choices"][0]["message"]["content"])["items"]
        return {i["note"]: i["category"] for i in items}
    except Exception:
        log.warning("Category suggestion failed", exc_info=True)
        return {}


def suggest(db: Session, user_id: int, notes: list[str], use_ai: bool = True) -> dict[str, dict]:
    """note -> {"category_id", "source": "history" | "ai"} for the notes that got one."""
    cats = db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == user_id, BudgetCategory.archived_at.is_(None))).all()
    # Suggestions only ever point at spending categories other than Others.
    skip = {c.id for c in cats if is_others(c) or c.is_investment}
    targets = {c.name: c.id for c in cats if c.id not in skip}
    hist = _history(db, user_id, skip)
    out: dict[str, dict] = {}
    left: list[str] = []
    for n in dict.fromkeys(notes):
        cid = hist.get(norm(n))
        if cid in targets.values():
            out[n] = {"category_id": cid, "source": "history"}
        elif len(norm(n)) >= MIN_NOTE:
            left.append(n)
    if use_ai and left and targets and settings.openai_api_key:
        for n, name in _ask_model(left[:MAX_AI_NOTES], list(targets)).items():
            if name in targets and n in left:
                out[n] = {"category_id": targets[name], "source": "ai"}
    return out
