"""v2 recurring payments (expense into a category, or income) and their catch-up sync."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetCategory, RecurringPayment, User
from app.schemas import V2RecurringIn, V2RecurringOut, V2RecurringUpdate
from app.services import v2_recurring
from app.services.subscriptions import first_due_on_or_after

router = APIRouter(prefix="/api/v2/recurring", tags=["v2"])


def _check_category(db: Session, user: User, kind: str, category_id: int | None) -> None:
    if kind == "income":
        if category_id is not None:
            raise HTTPException(400, "Income doesn't go into a category")
        return
    cat = db.get(BudgetCategory, category_id) if category_id else None
    if cat is None or cat.user_id != user.id:
        raise HTTPException(400, "Pick a category for this payment")


def _own(db: Session, user: User, rid: int) -> RecurringPayment:
    r = db.get(RecurringPayment, rid)
    if r is None or r.user_id != user.id:
        raise HTTPException(404, "Recurring payment not found")
    return r


@router.get("", response_model=list[V2RecurringOut])
def list_recurring(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(
        select(RecurringPayment).where(RecurringPayment.user_id == user.id).order_by(RecurringPayment.next_due_date)
    ).all()


@router.post("", response_model=V2RecurringOut, status_code=201)
def create_recurring(payload: V2RecurringIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_category(db, user, payload.kind, payload.category_id)
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(400, "End date is before the start date")
    r = RecurringPayment(
        user_id=user.id,
        **payload.model_dump(),
        # No backfill: the first auto-post is the next occurrence on/after today.
        next_due_date=first_due_on_or_after(payload.start_date, payload.frequency, date.today()),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return r


@router.patch("/{rid}", response_model=V2RecurringOut)
def update_recurring(rid: int, payload: V2RecurringUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    r = _own(db, user, rid)
    data = payload.model_dump(exclude_unset=True)
    if "category_id" in data:
        _check_category(db, user, r.kind, data["category_id"])
    if data.get("active") and not r.active:
        # Resuming never backfills the paused stretch.
        r.next_due_date = first_due_on_or_after(r.start_date, r.frequency, date.today())
    for k, v in data.items():
        setattr(r, k, v)
    db.commit()
    db.refresh(r)
    return r


@router.delete("/{rid}", status_code=204)
def delete_recurring(rid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(_own(db, user, rid))
    db.commit()


@router.post("/sync")
def sync_recurring(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return {"posted": v2_recurring.post_due(db, user, date.today())}
