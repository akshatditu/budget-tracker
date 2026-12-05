"""Voice expense entry. Both routes only return drafts; the user saves each one through
the normal entries endpoint after checking it in the Add spending sheet."""
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetCategory, User
from app.routers.v2_budget import v2_year
from app.schemas import VoiceParseOut, VoiceTextIn
from app.services import voice_parse

router = APIRouter(prefix="/api/v2/voice", tags=["v2"])

MAX_AUDIO_BYTES = 1_000_000  # ~25 s of compressed speech
LIMITS = ((60, 10), (86_400, 200))  # (window seconds, max calls) per user

_calls: dict[int, deque[float]] = defaultdict(deque)


def _rate_limit(user_id: int) -> None:
    """In-memory sliding window. Fine for one Render instance and a single user."""
    now = time.monotonic()
    calls = _calls[user_id]
    while calls and now - calls[0] > LIMITS[-1][0]:
        calls.popleft()
    for window, cap in LIMITS:
        if sum(1 for t in calls if now - t <= window) >= cap:
            raise HTTPException(429, "Too many voice entries. Try again in a bit.")
    calls.append(now)


def _check_ready(user: User) -> None:
    if not settings.openai_api_key:
        raise HTTPException(503, "Voice entry is not set up")
    _rate_limit(user.id)


def _parse(text: str, year: int, db: Session, user: User) -> dict:
    v2_year(year, db, user)
    cats = db.scalars(
        select(BudgetCategory)
        .where(BudgetCategory.user_id == user.id, BudgetCategory.archived_at.is_(None))
        .order_by(BudgetCategory.sort_order, BudgetCategory.id)
    ).all()
    if not cats:
        return {"transcript": text, "drafts": [], "warnings": ["Add a category first"]}
    names = {c.name: c.id for c in cats}
    fallback = next((c.id for c in cats if c.name.lower() == "others"), cats[0].id)
    today = voice_parse.today_ist()
    raw = voice_parse.extract_entries(text, list(names), today, year)
    if raw is None:
        return {"transcript": text, "drafts": [], "warnings": ["Couldn't read that. Fill it in below."]}
    drafts, warnings = voice_parse.build_drafts(raw, names, fallback, today, year)
    return {"transcript": text, "drafts": drafts, "warnings": warnings}


@router.post("/parse-text", response_model=VoiceParseOut)
def parse_text(payload: VoiceTextIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_ready(user)
    return _parse(payload.text.strip(), payload.year, db, user)


@router.post("/parse", response_model=VoiceParseOut)
def parse_audio(
    year: int = Form(...),
    audio: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _check_ready(user)
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Recording is too long. Keep it under 25 seconds.")
    if not data:
        raise HTTPException(400, "The recording was empty")
    v2_year(year, db, user)
    names = list(
        db.scalars(
            select(BudgetCategory.name).where(BudgetCategory.user_id == user.id, BudgetCategory.archived_at.is_(None))
        )
    )
    text = voice_parse.transcribe(data, audio.filename or "voice.webm", audio.content_type or "audio/webm", names)
    if text is None:
        raise HTTPException(502, "Couldn't transcribe that. Try again or type it.")
    if not text:
        return {"transcript": "", "drafts": [], "warnings": ["Didn't catch anything. Try again."]}
    return _parse(text, year, db, user)
