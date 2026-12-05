"""v2 categories: drop Monthly/Yearly mode, seed defaults once per user

A category is just a category now; any of them can be in a year's annual budget.
Existing annual amounts stay. users.v2_defaults_seeded is set for users who already
have v2 categories, so they don't get the defaults added on top.

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e6f7a8b9c0d1"
down_revision: Union[str, None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("budget_categories", "mode")
    op.add_column("users", sa.Column("v2_defaults_seeded", sa.Boolean(), server_default="false", nullable=False))
    op.execute(
        "UPDATE users SET v2_defaults_seeded = true "
        "WHERE EXISTS (SELECT 1 FROM budget_categories c WHERE c.user_id = users.id)"
    )


def downgrade() -> None:
    op.drop_column("users", "v2_defaults_seeded")
    op.add_column(
        "budget_categories",
        sa.Column("mode", sa.String(length=10), server_default="monthly", nullable=False),
    )
    # Categories with an annual amount were the Yearly ones.
    op.execute(
        "UPDATE budget_categories SET mode = 'yearly' "
        "WHERE id IN (SELECT category_id FROM category_year_budgets)"
    )
