"""Seller payouts

Revision ID: 0053_seller_payouts
Revises: 0052_document_releases
Create Date: 2026-11-28

M5 · S12, CX-121 (A-087); docs/04_data_model.md → "Seller payouts (0053)".

* new ``seller_payouts`` (one live per seller milestone; requested →
  approved → paid with the bank reference, or rejected) and
  ``payout_approvals`` (one per person).

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0053_seller_payouts"
down_revision: Union[str, None] = "0052_document_releases"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LIVE = sa.text("status <> 'rejected'")


def upgrade() -> None:
    op.create_table(
        "seller_payouts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("milestone_id", sa.Uuid(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("bank_account_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_by", sa.Uuid(), nullable=True),
        sa.Column("bank_reference", sa.String(60), nullable=True),
        sa.Column("rejected_reason", sa.String(300), nullable=True),
        sa.CheckConstraint("status IN ('requested', 'approved', 'paid', 'rejected')", name="ck_seller_payouts_status"),
        sa.CheckConstraint("amount_minor > 0", name="ck_seller_payouts_amount"),
        sa.CheckConstraint("status <> 'paid' OR (paid_at IS NOT NULL AND bank_reference IS NOT NULL)",
                           name="ck_seller_payouts_paid"),
        sa.CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_seller_payouts_rejected"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_seller_payouts_deal_id"),
        sa.ForeignKeyConstraint(["milestone_id"], ["payment_milestones.id"], ondelete="RESTRICT",
                                name="fk_seller_payouts_milestone_id"),
        sa.ForeignKeyConstraint(["bank_account_id"], ["bank_accounts.id"], ondelete="RESTRICT",
                                name="fk_seller_payouts_bank_account_id"),
        sa.ForeignKeyConstraint(["requested_by"], ["admin_users.id"], ondelete="RESTRICT",
                                name="fk_seller_payouts_requested_by"),
        sa.ForeignKeyConstraint(["paid_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_seller_payouts_paid_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_seller_payouts_live", "seller_payouts", ["milestone_id"], unique=True,
                    sqlite_where=LIVE, postgresql_where=LIVE)
    op.create_table(
        "payout_approvals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("payout_id", sa.Uuid(), nullable=False),
        sa.Column("admin_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["payout_id"], ["seller_payouts.id"], ondelete="RESTRICT",
                                name="fk_payout_approvals_payout_id"),
        sa.ForeignKeyConstraint(["admin_id"], ["admin_users.id"], ondelete="RESTRICT", name="fk_payout_approvals_admin_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("payout_id", "admin_id", name="uq_payout_approvals_person"),
    )


def downgrade() -> None:
    op.drop_table("payout_approvals")
    op.drop_index("uq_seller_payouts_live", table_name="seller_payouts")
    op.drop_table("seller_payouts")
