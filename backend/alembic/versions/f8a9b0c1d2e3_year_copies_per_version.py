"""budget years: one copy per version, plus a live flag

Lets a year hold a classic (v1) copy and a v2 copy side by side while 2026 moves onto
v2. The unique key becomes (user, year, version); `live` marks the copy the app opens
and recurring items post into, and a partial unique index keeps one live copy per year.
Every existing row becomes live, so nothing changes until a second copy is added.

Downgrade only works while no year has two copies (delete the extra copy first).

Revision ID: f8a9b0c1d2e3
Revises: e6f7a8b9c0d1
Create Date: 2026-12-06
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f8a9b0c1d2e3"
down_revision: Union[str, None] = "e6f7a8b9c0d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("budget_years", sa.Column("live", sa.Boolean(), server_default="true", nullable=False))
    op.drop_constraint("uq_year_per_user", "budget_years", type_="unique")
    op.create_unique_constraint("uq_year_version_per_user", "budget_years", ["user_id", "year", "version"])
    op.create_index(
        "uq_live_year_per_user", "budget_years", ["user_id", "year"],
        unique=True, postgresql_where=sa.text("live"),
    )


def downgrade() -> None:
    op.drop_index("uq_live_year_per_user", table_name="budget_years")
    op.drop_constraint("uq_year_version_per_user", "budget_years", type_="unique")
    op.create_unique_constraint("uq_year_per_user", "budget_years", ["user_id", "year"])
    op.drop_column("budget_years", "live")
