"""v2 foundation: year version flag + flat-category tables

Adds budget_years.version (1 = classic, 2 = v2) and the v2 tables: budget_categories,
category_year_budgets, category_month_budgets, budget_months, entries. No v1 data is
changed. Years from 2027 on are switched to version 2; any v1 rows they hold are left
in place and simply no longer read.

Revision ID: c4d5e6f7a8b9
Revises: b1c2d3e4f5a6
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, None] = "b1c2d3e4f5a6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _owner_cols():
    return [
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    ]


def _year_col():
    return sa.Column(
        "budget_year_id", sa.Integer(), sa.ForeignKey("budget_years.id", ondelete="CASCADE"), nullable=False
    )


def _cat_col():
    return sa.Column(
        "category_id", sa.Integer(), sa.ForeignKey("budget_categories.id", ondelete="CASCADE"), nullable=False
    )


def upgrade() -> None:
    op.add_column("budget_years", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.execute("UPDATE budget_years SET version = 2 WHERE year >= 2027")

    op.create_table(
        "budget_categories",
        *_owner_cols(),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("icon", sa.String(length=40), nullable=False),
        sa.Column("color", sa.String(length=20), nullable=False),
        sa.Column("mode", sa.String(length=10), nullable=False, server_default="monthly"),
        sa.Column("is_investment", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_budget_categories_user_id", "budget_categories", ["user_id"])

    op.create_table(
        "category_year_budgets",
        *_owner_cols(),
        _year_col(),
        _cat_col(),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("budget_year_id", "category_id", name="uq_cat_year_budget"),
    )
    op.create_table(
        "category_month_budgets",
        *_owner_cols(),
        _year_col(),
        _cat_col(),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("budget_year_id", "category_id", "month", name="uq_cat_month_budget"),
    )
    op.create_table(
        "budget_months",
        *_owner_cols(),
        _year_col(),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("budget_year_id", "month", name="uq_budget_month"),
    )
    op.create_table(
        "entries",
        *_owner_cols(),
        _year_col(),
        _cat_col(),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    for table in ("category_year_budgets", "category_month_budgets", "budget_months", "entries"):
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])
        op.create_index(f"ix_{table}_budget_year_id", table, ["budget_year_id"])
    for table in ("category_year_budgets", "category_month_budgets", "entries"):
        op.create_index(f"ix_{table}_category_id", table, ["category_id"])
    op.create_index("ix_entries_entry_date", "entries", ["entry_date"])


def downgrade() -> None:
    for table in ("entries", "budget_months", "category_month_budgets", "category_year_budgets", "budget_categories"):
        op.drop_table(table)
    op.drop_column("budget_years", "version")
