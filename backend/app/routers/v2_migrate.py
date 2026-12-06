"""Moving a classic year (2026) onto v2 side by side: the mapping sheet, a dry run, the
copy, the check, rolling back, and switching which copy is live. The classic copy is
never changed here; see services/v2_migrate.py."""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import V2_FIRST_YEAR, User
from app.schemas import V2DeleteClassicIn, V2LiveIn, V2MigrateIn
from app.services import v2_migrate as svc
from app.services.v2_defaults import ensure_default_categories

router = APIRouter(prefix="/api/v2/migrate/{year}", tags=["v2"])


def _check_year(year: int) -> None:
    if year >= V2_FIRST_YEAR:
        raise HTTPException(400, f"{year} already uses the new budget")


def _rows(payload: V2MigrateIn) -> list[svc.MapRow]:
    return [svc.MapRow(**r.model_dump()) for r in payload.rows]


def _status(db: Session, user: User, year: int) -> dict:
    v1, v2 = svc.copies(db, user, year)
    return {
        "year": year,
        "has_classic": v1 is not None,
        "has_new": v2 is not None,
        "live_version": 2 if v2 is not None and v2.live else 1,
    }


@router.get("")
def status(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    ensure_default_categories(db, user)
    out = _status(db, user, year)
    out["proposal"] = svc.proposal(db, user, year) if out["has_classic"] else []
    return out


@router.post("/dry-run")
def dry_run(year: int, payload: V2MigrateIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Build the copy, report what it holds and whether it matches, then throw it away."""
    _check_year(year)
    try:
        v2 = svc.build_copy(db, user, year, _rows(payload))
        return {"summary": svc.summary(db, v2), "verify": svc.verify(db, user, year)}
    finally:
        db.rollback()


@router.post("/run")
def run(year: int, payload: V2MigrateIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    v2 = svc.build_copy(db, user, year, _rows(payload))
    result = svc.verify(db, user, year)
    if not result["ok"]:
        db.rollback()
        raise HTTPException(409, "The copy didn't match the classic year, so nothing was saved: " + "; ".join(result["problems"][:5]))
    db.commit()
    return {"summary": svc.summary(db, v2), "verify": result}


@router.get("/verify")
def verify(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    _, v2 = svc.copies(db, user, year)
    result = svc.verify(db, user, year)
    return {"summary": svc.summary(db, v2), "verify": result}


@router.post("/rollback")
def rollback(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    svc.rollback(db, user, year)
    db.commit()
    return _status(db, user, year)


@router.post("/live")
def set_live(year: int, payload: V2LiveIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    svc.set_live(db, user, year, payload.version)
    db.commit()
    return _status(db, user, year)


@router.post("/catch-up")
def catch_up(year: int, payload: V2MigrateIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Copy classic transactions and income added since the copy; nothing in the new copy is lost."""
    _check_year(year)
    added = svc.catch_up(db, user, year, _rows(payload))
    db.commit()
    return added


@router.get("/export.csv")
def export_csv(year: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _check_year(year)
    return Response(
        svc.export_classic(db, user, year),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="classic-{year}.csv"'},
    )


@router.post("/delete-classic")
def delete_classic(year: int, payload: V2DeleteClassicIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Delete classic `year` for good. Needs the new copy live and holding every classic transaction."""
    _check_year(year)
    if payload.confirm.strip().lower() != f"delete classic {year}":
        raise HTTPException(400, f'Type "delete classic {year}" to confirm')
    svc.delete_classic(db, user, year)
    db.commit()
    return _status(db, user, year)
