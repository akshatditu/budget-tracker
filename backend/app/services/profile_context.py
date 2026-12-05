"""Lifestyle profile helpers.

The profile is collected by the wizard's optional "About your life" step and
stored once per user (see models.UserProfile). The rule-based allocation receives
it as a plain dict of the non-null fields.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User, UserProfile
from app.schemas import LifestyleProfileIn

_FIELDS = (
    "family_size",
    "dependents",
    "earners",
    "city_tier",
    "short_term_goals",
    "long_term_goals",
    "emergency_fund",
    "other_loans",
    "savings_level",
)

def upsert_profile(db: Session, user: User, data: LifestyleProfileIn) -> UserProfile:
    """Get-or-create the user's profile row and assign the submitted fields.

    Flushes but does not commit — the caller owns the transaction.
    """
    row = db.scalars(select(UserProfile).where(UserProfile.user_id == user.id)).first()
    if row is None:
        row = UserProfile(user_id=user.id)
        db.add(row)
    for field in _FIELDS:
        setattr(row, field, getattr(data, field))
    db.flush()
    return row


def profile_dict(db: Session, user: User) -> dict | None:
    """The user's profile as a dict of non-null fields, or None when absent/empty."""
    row = db.scalars(select(UserProfile).where(UserProfile.user_id == user.id)).first()
    if row is None:
        return None
    out = {f: getattr(row, f) for f in _FIELDS if getattr(row, f) is not None}
    return out or None
