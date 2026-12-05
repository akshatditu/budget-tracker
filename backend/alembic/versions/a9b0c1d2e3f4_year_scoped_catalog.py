"""per-year sections and items (budget_year_categories / budget_year_subcategories)

Sections and sub-items used to be global, so anything created while setting up 2027
also appeared in 2026 with zero values, and archiving in 2026 hid it from 2027 too.
Each year now lists its own sections and items.

Backfill, per budget year Y:
- an item belongs to Y if it was visible there under the old archive rule AND it has a
  budget or transactions in Y, or it has no budget/transactions in any year yet (a
  freshly added item keeps showing everywhere it did, so nothing disappears);
- a section belongs to Y if any of its items do, or it has no items in any year.
So items created for 2027 (budgeted only in 2027) land in 2027 only.

Revision ID: a9b0c1d2e3f4
Revises: f7a8b9c0d1e2
Create Date: 2026-12-05 03:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a9b0c1d2e3f4'
down_revision: Union[str, None] = 'f7a8b9c0d1e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_data(year_filter: str) -> str:
    return f"""(
        EXISTS (SELECT 1 FROM transactions t WHERE t.subcategory_id = s.id {year_filter.format(a='t')})
        OR EXISTS (SELECT 1 FROM annual_budgets a WHERE a.subcategory_id = s.id {year_filter.format(a='a')})
        OR EXISTS (SELECT 1 FROM monthly_budgets m WHERE m.subcategory_id = s.id {year_filter.format(a='m')})
    )"""


def upgrade() -> None:
    op.create_table(
        'budget_year_categories',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('budget_year_id', sa.Integer(), nullable=False),
        sa.Column('category_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['budget_year_id'], ['budget_years.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['category_id'], ['categories.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('budget_year_id', 'category_id', name='uq_year_category'),
    )
    op.create_index(op.f('ix_budget_year_categories_budget_year_id'), 'budget_year_categories', ['budget_year_id'])
    op.create_index(op.f('ix_budget_year_categories_category_id'), 'budget_year_categories', ['category_id'])
    op.create_table(
        'budget_year_subcategories',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('budget_year_id', sa.Integer(), nullable=False),
        sa.Column('subcategory_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['budget_year_id'], ['budget_years.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['subcategory_id'], ['subcategories.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('budget_year_id', 'subcategory_id', name='uq_year_subcategory'),
    )
    op.create_index(op.f('ix_budget_year_subcategories_budget_year_id'), 'budget_year_subcategories', ['budget_year_id'])
    op.create_index(op.f('ix_budget_year_subcategories_subcategory_id'), 'budget_year_subcategories', ['subcategory_id'])

    op.execute(f"""
        INSERT INTO budget_year_subcategories (budget_year_id, subcategory_id)
        SELECT y.id, s.id
        FROM subcategories s JOIN budget_years y ON y.user_id = s.user_id
        WHERE (NOT s.archived OR s.archived_from_year > y.year)
          AND ({_has_data("AND {a}.budget_year_id = y.id")} OR NOT {_has_data("")})
    """)
    op.execute("""
        INSERT INTO budget_year_categories (budget_year_id, category_id)
        SELECT y.id, c.id
        FROM categories c JOIN budget_years y ON y.user_id = c.user_id
        WHERE EXISTS (
                SELECT 1 FROM budget_year_subcategories ys JOIN subcategories s ON s.id = ys.subcategory_id
                WHERE ys.budget_year_id = y.id AND s.category_id = c.id)
           OR NOT EXISTS (
                SELECT 1 FROM budget_year_subcategories ys JOIN subcategories s ON s.id = ys.subcategory_id
                WHERE s.category_id = c.id)
    """)


def downgrade() -> None:
    op.drop_table('budget_year_subcategories')
    op.drop_table('budget_year_categories')
