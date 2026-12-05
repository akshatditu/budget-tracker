"""v2 recurring payments + income entries

Adds recurring_payments (expense -> entries, income -> income_entries),
income_entries, and entries.recurring_id. v2 tables only; v1 is untouched.

Revision ID: d5e6f7a8b9c0
Revises: c4d5e6f7a8b9
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, None] = "c4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "recurring_payments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False, server_default="expense"),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("category_id", sa.Integer(), sa.ForeignKey("budget_categories.id", ondelete="CASCADE"), nullable=True),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.Column("frequency", sa.String(length=20), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("next_due_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_recurring_payments_user_id", "recurring_payments", ["user_id"])
    op.create_index("ix_recurring_payments_category_id", "recurring_payments", ["category_id"])
    op.create_index("ix_recurring_payments_next_due_date", "recurring_payments", ["next_due_date"])

    op.create_table(
        "income_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("budget_year_id", sa.Integer(), sa.ForeignKey("budget_years.id", ondelete="CASCADE"), nullable=False),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("source", sa.String(length=120), nullable=False),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("recurring_id", sa.Integer(), sa.ForeignKey("recurring_payments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    for col in ("user_id", "budget_year_id", "entry_date", "recurring_id"):
        op.create_index(f"ix_income_entries_{col}", "income_entries", [col])

    op.add_column(
        "entries",
        sa.Column("recurring_id", sa.Integer(), sa.ForeignKey("recurring_payments.id", ondelete="SET NULL"), nullable=True),
    )
    op.create_index("ix_entries_recurring_id", "entries", ["recurring_id"])


def downgrade() -> None:
    op.drop_index("ix_entries_recurring_id", table_name="entries")
    op.drop_column("entries", "recurring_id")
    op.drop_table("income_entries")
    op.drop_table("recurring_payments")
