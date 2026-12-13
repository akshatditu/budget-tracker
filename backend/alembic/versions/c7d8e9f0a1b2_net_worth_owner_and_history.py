"""net worth: holding owner + monthly net worth snapshots

amount is EncryptedNumeric -> sa.Text(), like the other money columns. History starts
with the first holding change after this migration (no backfill: past totals aren't known).

Revision ID: c7d8e9f0a1b2
Revises: a0b1c2d3e4f5
Create Date: 2026-12-13 10:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7d8e9f0a1b2"
down_revision: Union[str, None] = "a0b1c2d3e4f5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("asset_holdings", sa.Column("owner", sa.String(length=60), nullable=True))
    op.create_table(
        "net_worth_snapshots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("amount", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "month", name="uq_net_worth_snapshot_month"),
    )
    op.create_index("ix_net_worth_snapshots_user_id", "net_worth_snapshots", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_net_worth_snapshots_user_id", table_name="net_worth_snapshots")
    op.drop_table("net_worth_snapshots")
    op.drop_column("asset_holdings", "owner")
