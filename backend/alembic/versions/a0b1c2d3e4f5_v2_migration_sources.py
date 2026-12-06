"""v2 copy of a classic year: remember where copied rows came from

budget_categories.migrated_for_year marks categories created when a classic year is
copied onto v2 (rolling the copy back removes them). entries.source_transaction_id and
income_entries.source_income_id point at the classic rows they were copied from, so the
check can match old and new one to one. All nullable; existing rows are unchanged.

Revision ID: a0b1c2d3e4f5
Revises: f8a9b0c1d2e3
Create Date: 2026-12-06
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a0b1c2d3e4f5"
down_revision: Union[str, None] = "f8a9b0c1d2e3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("budget_categories", sa.Column("migrated_for_year", sa.Integer(), nullable=True))
    op.add_column("entries", sa.Column("source_transaction_id", sa.Integer(), nullable=True))
    op.create_index("ix_entries_source_transaction_id", "entries", ["source_transaction_id"])
    op.add_column("income_entries", sa.Column("source_income_id", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("income_entries", "source_income_id")
    op.drop_index("ix_entries_source_transaction_id", table_name="entries")
    op.drop_column("entries", "source_transaction_id")
    op.drop_column("budget_categories", "migrated_for_year")
