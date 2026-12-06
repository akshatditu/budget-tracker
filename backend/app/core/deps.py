"""Auth seam. The signed session cookie (set by routers/auth.py after Google SSO)
carries the logged-in user's email; every request resolves the user from it."""
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import BudgetYear, User


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    email = request.session.get("user_email")
    if not email:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user = db.scalars(select(User).where(User.email == email)).first()
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


def get_year_or_404(year: int, db: Session, user: User, version: int | None = None) -> BudgetYear:
    """The user's copy of `year`. A year can hold a classic (v1) and a v2 copy side by side:
    pass `version` to get that copy when it exists; otherwise (or with no version) the live
    copy is returned, so a year with one copy behaves exactly as before."""
    rows = db.scalars(
        select(BudgetYear).where(BudgetYear.user_id == user.id, BudgetYear.year == year)
    ).all()
    by = next((r for r in rows if r.version == version), None) or next((r for r in rows if r.live), None)
    if by is None and rows:
        by = rows[0]
    if by is None:
        raise HTTPException(status_code=404, detail=f"Budget year {year} not found")
    return by
