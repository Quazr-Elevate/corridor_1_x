"""Escrow releases, merchanting clocks and finance alerts

Revision ID: 0047_escrow_and_clocks
Revises: 0046_banking
Create Date: 2026-11-28

M5 · S10, CX-113, CX-114 (A-084); docs/04_data_model.md → "Escrow and merchanting clocks (0047)".

* new ``escrow_releases`` (two stages per deal, one live request per stage)
  and ``release_approvals`` (one finance and one logistics approval, by two
  different people).
* new ``merchanting_clocks`` (completion and outlay, one each per deal) and
  ``finance_alerts``.
* ``trade_settings`` gains ``merchanting_completion_months`` (9, placeholder
  until the AD bank confirms it).

No existing rows change. Reversible.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0047_escrow_and_clocks"
down_revision: Union[str, None] = "0046_banking"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LIVE = sa.text("status <> 'rejected'")


def upgrade() -> None:
    op.create_table(
        "escrow_releases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("stage", sa.SmallInteger(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.CHAR(3), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=True),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("released_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejected_reason", sa.String(300), nullable=True),
        sa.CheckConstraint("stage IN (1, 2)", name="ck_escrow_releases_stage"),
        sa.CheckConstraint("status IN ('requested', 'released', 'rejected')", name="ck_escrow_releases_status"),
        sa.CheckConstraint("amount_minor > 0", name="ck_escrow_releases_amount"),
        sa.CheckConstraint("status <> 'released' OR released_at IS NOT NULL", name="ck_escrow_releases_released_at"),
        sa.CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_escrow_releases_rejected"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_escrow_releases_deal_id"),
        sa.ForeignKeyConstraint(["requested_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_escrow_releases_requested_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_escrow_releases_live", "escrow_releases", ["deal_id", "stage"], unique=True,
                    sqlite_where=LIVE, postgresql_where=LIVE)
    op.create_table(
        "release_approvals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("release_id", sa.Uuid(), nullable=False),
        sa.Column("side", sa.String(10), nullable=False),
        sa.Column("admin_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("side IN ('finance', 'logistics')", name="ck_release_approvals_side"),
        sa.ForeignKeyConstraint(["release_id"], ["escrow_releases.id"], ondelete="RESTRICT",
                                name="fk_release_approvals_release_id"),
        sa.ForeignKeyConstraint(["admin_id"], ["admin_users.id"], ondelete="RESTRICT",
                                name="fk_release_approvals_admin_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("release_id", "side", name="uq_release_approvals_side"),
        sa.UniqueConstraint("release_id", "admin_id", name="uq_release_approvals_person"),
    )
    op.create_table(
        "merchanting_clocks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deadline_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("warned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("defaulted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind IN ('completion', 'outlay')", name="ck_merchanting_clocks_kind"),
        sa.CheckConstraint("deadline_at > started_at", name="ck_merchanting_clocks_deadline"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_merchanting_clocks_deal_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("deal_id", "kind", name="uq_merchanting_clocks_deal_kind"),
    )
    op.create_index("ix_merchanting_clocks_open", "merchanting_clocks", ["completed_at", "deadline_at"])
    op.create_table(
        "finance_alerts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=True),
        sa.Column("message", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint("kind IN ('deadline_near', 'deadline_missed', 'second_default')",
                           name="ck_finance_alerts_kind"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_finance_alerts_deal_id"),
        sa.ForeignKeyConstraint(["acknowledged_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_finance_alerts_acknowledged_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_finance_alerts_open", "finance_alerts", ["acknowledged_at", "created_at"])
    settings = sa.table("trade_settings", sa.column("key", sa.String), sa.column("value", sa.Numeric(12, 4)),
                        sa.column("is_placeholder", sa.Boolean))
    op.bulk_insert(settings, [{"key": "merchanting_completion_months", "value": Decimal(9), "is_placeholder": True}])


def downgrade() -> None:
    op.execute("DELETE FROM trade_settings WHERE key = 'merchanting_completion_months'")
    op.drop_index("ix_finance_alerts_open", table_name="finance_alerts")
    op.drop_table("finance_alerts")
    op.drop_index("ix_merchanting_clocks_open", table_name="merchanting_clocks")
    op.drop_table("merchanting_clocks")
    op.drop_table("release_approvals")
    op.drop_index("uq_escrow_releases_live", table_name="escrow_releases")
    op.drop_table("escrow_releases")
