"""add subcategories.archived_from_year (archive per year, not globally)

Archiving used to hide a sub-item from every year, which blanked out 2026 once its
items were archived while setting up 2027. Archived rows that have budget or ledger
data in 2026 or earlier are backfilled as "archived from 2027", so those years show
them again; archived rows with no data stay hidden everywhere (NULL).

Revision ID: f7a8b9c0d1e2
Revises: e1f2a3b4c5d6
Create Date: 2026-11-28 13:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f7a8b9c0d1e2'
down_revision: Union[str, None] = 'e1f2a3b4c5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('subcategories', sa.Column('archived_from_year', sa.Integer(), nullable=True))
    op.execute(
        """
        UPDATE subcategories s SET archived_from_year = 2027
        WHERE s.archived AND EXISTS (
            SELECT 1 FROM budget_years y
            WHERE y.user_id = s.user_id AND y.year <= 2026 AND (
                EXISTS (SELECT 1 FROM transactions t WHERE t.budget_year_id = y.id AND t.subcategory_id = s.id)
                OR EXISTS (SELECT 1 FROM annual_budgets a WHERE a.budget_year_id = y.id AND a.subcategory_id = s.id)
                OR EXISTS (SELECT 1 FROM monthly_budgets m WHERE m.budget_year_id = y.id AND m.subcategory_id = s.id)
            )
        )
        """
    )


def downgrade() -> None:
    op.drop_column('subcategories', 'archived_from_year')
