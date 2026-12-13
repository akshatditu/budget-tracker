"""Category suggestions for Others: one note (Add spending sheet) or a year's Others
entries (the Sort Others screen). Read-only; moves go through the entries endpoint."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetCategory, Entry, User
from app.routers.v2_budget import v2_year
from app.routers.v2_voice import _rate_limit
from app.schemas import V2OthersOut, V2SuggestIn, V2SuggestOut
from app.services import v2_suggest
from app.services.rollup import f

router = APIRouter(prefix="/api/v2", tags=["v2"])


@router.post("/suggest-category", response_model=V2SuggestOut)
def suggest_one(payload: V2SuggestIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """History only by default (cheap, fine on every keystroke); `ai` asks the model too."""
    if payload.ai:
        _rate_limit(user.id)
    hit = v2_suggest.suggest(db, user.id, [payload.note], use_ai=payload.ai).get(payload.note)
    return hit or {"category_id": None, "source": None}


@router.get("/years/{year}/others", response_model=V2OthersOut)
def others(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """The year's entries filed under Others, each with a suggested category if one fits."""
    by = v2_year(year, db, user)
    ids = [c.id for c in db.scalars(select(BudgetCategory).where(BudgetCategory.user_id == user.id)) if v2_suggest.is_others(c)]
    rows = db.scalars(select(Entry).where(Entry.budget_year_id == by.id, Entry.category_id.in_(ids)).order_by(Entry.entry_date.desc())).all() if ids else []
    try:
        _rate_limit(user.id)  # shared with voice entry; past the limit, history only
        use_ai = True
    except HTTPException:
        use_ai = False
    hints = v2_suggest.suggest(db, user.id, [r.note or "" for r in rows], use_ai=use_ai)
    return {
        "entries": [
            {"id": r.id, "entry_date": r.entry_date, "amount": f(r.amount), "note": r.note,
             "category_id": (hints.get(r.note or "") or {}).get("category_id"), "source": (hints.get(r.note or "") or {}).get("source")}
            for r in rows
        ],
    }
