"""The default v2 categories every user starts with ("Others" is the Add spending default). Created once per user (the first
time a v2 screen loads); after that the user edits, archives or deletes them freely."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BudgetCategory, User

DEFAULT_CATEGORIES = [
    {"name": "Rent", "icon": "house", "color": "blue"},
    {"name": "Groceries", "icon": "cart", "color": "green"},
    {"name": "Bills & utilities", "icon": "electricity", "color": "amber"},
    {"name": "Fuel", "icon": "fuel", "color": "orange"},
    {"name": "Eating out", "icon": "dining", "color": "red"},
    {"name": "Shopping", "icon": "shopping", "color": "pink"},
    {"name": "Entertainment", "icon": "movies", "color": "purple"},
    {"name": "Health", "icon": "health", "color": "teal"},
    {"name": "Travel", "icon": "luggage", "color": "sky"},
    {"name": "Investments", "icon": "savings", "color": "indigo", "is_investment": True},
    {"name": "Others", "icon": "tag", "color": "slate"},
]


def ensure_default_categories(db: Session, user: User) -> None:
    if user.v2_defaults_seeded:
        return
    # Lock the user row so two screens loading at once don't both seed.
    if db.scalar(select(User.v2_defaults_seeded).where(User.id == user.id).with_for_update()):
        db.rollback()
        return
    taken = {n.lower() for n in db.scalars(select(BudgetCategory.name).where(BudgetCategory.user_id == user.id))}
    order = len(taken)
    for c in DEFAULT_CATEGORIES:
        if c["name"].lower() not in taken:
            db.add(BudgetCategory(user_id=user.id, sort_order=order, **c))
            order += 1
    user.v2_defaults_seeded = True
    db.commit()
