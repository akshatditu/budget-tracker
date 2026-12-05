"""v2 (2027+) income entries for a year."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import extract, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import BudgetYear, IncomeEntry, User
from app.routers.v2_budget import v2_year
from app.schemas import V2IncomeIn, V2IncomeOut, V2IncomeUpdate
from app.services.rollup import f

router = APIRouter(prefix="/api/v2/years/{year}/income", tags=["v2"])


def _out(e: IncomeEntry) -> dict:
    return {"id": e.id, "entry_date": e.entry_date, "source": e.source, "amount": f(e.amount), "note": e.note, "recurring": e.recurring_id is not None}


def _own(db: Session, user: User, by: BudgetYear, iid: int) -> IncomeEntry:
    e = db.get(IncomeEntry, iid)
    if e is None or e.user_id != user.id or e.budget_year_id != by.id:
        raise HTTPException(404, "Income not found")
    return e


def _check_date(by: BudgetYear, d) -> None:
    if d.year != by.year:
        raise HTTPException(400, f"The date must be in {by.year}")


@router.get("", response_model=list[V2IncomeOut])
def list_income(year: int, month: int | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    q = select(IncomeEntry).where(IncomeEntry.budget_year_id == by.id)
    if month:
        q = q.where(extract("month", IncomeEntry.entry_date) == month)
    return [_out(e) for e in db.scalars(q.order_by(IncomeEntry.entry_date.desc(), IncomeEntry.id.desc()))]


@router.post("", response_model=V2IncomeOut, status_code=201)
def create_income(year: int, payload: V2IncomeIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    _check_date(by, payload.entry_date)
    e = IncomeEntry(user_id=user.id, budget_year_id=by.id, **payload.model_dump())
    db.add(e)
    db.commit()
    db.refresh(e)
    return _out(e)


@router.patch("/{iid}", response_model=V2IncomeOut)
def update_income(year: int, iid: int, payload: V2IncomeUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    e = _own(db, user, by, iid)
    data = payload.model_dump(exclude_unset=True)
    if "entry_date" in data:
        _check_date(by, data["entry_date"])
    for k, v in data.items():
        setattr(e, k, v)
    db.commit()
    db.refresh(e)
    return _out(e)


@router.delete("/{iid}", status_code=204)
def delete_income(year: int, iid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    by = v2_year(year, db, user)
    db.delete(_own(db, user, by, iid))
    db.commit()
