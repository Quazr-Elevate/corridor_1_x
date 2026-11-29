"""Arrival, delivery, claims and settlement alerts

Revision ID: 0054_acceptance
Revises: 0053_seller_payouts
Create Date: 2026-11-28

M5 · S12, CX-122 (A-087); docs/04_data_model.md → "Acceptance and settlement (0054)".

* ``shipments`` gains ``arrived_at``, ``delivered_at`` and
  ``claim_window_ends_at``.
* new ``deal_claims`` (one open per deal).
* ``finance_alerts.kind`` widens to 20 characters and allows
  ``settlement_blocked``.

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0054_acceptance"
down_revision: Union[str, None] = "0053_seller_payouts"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OPEN = sa.text("status = 'open'")
OLD_KINDS = "kind IN ('deadline_near', 'deadline_missed', 'second_default')"
NEW_KINDS = "kind IN ('deadline_near', 'deadline_missed', 'second_default', 'settlement_blocked')"


def upgrade() -> None:
    with op.batch_alter_table("shipments") as batch:
        batch.add_column(sa.Column("arrived_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("claim_window_ends_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        "deal_claims",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("reason", sa.String(2000), nullable=False),
        sa.Column("raised_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("raised_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("settled_by", sa.Uuid(), nullable=True),
        sa.Column("settlement_note", sa.String(1000), nullable=True),
        sa.CheckConstraint("status IN ('open', 'settled')", name="ck_deal_claims_status"),
        sa.CheckConstraint("status <> 'settled' OR (settled_at IS NOT NULL AND settlement_note IS NOT NULL)",
                           name="ck_deal_claims_settled"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_deal_claims_deal_id"),
        sa.ForeignKeyConstraint(["raised_by_user_id"], ["users.id"], ondelete="SET NULL",
                                name="fk_deal_claims_raised_by_user_id"),
        sa.ForeignKeyConstraint(["settled_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_deal_claims_settled_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_deal_claims_open", "deal_claims", ["deal_id"], unique=True,
                    sqlite_where=OPEN, postgresql_where=OPEN)
    with op.batch_alter_table("finance_alerts") as batch:
        batch.alter_column("kind", type_=sa.String(20), existing_type=sa.String(16), existing_nullable=False)
        batch.drop_constraint("ck_finance_alerts_kind", type_="check")
        batch.create_check_constraint("ck_finance_alerts_kind", NEW_KINDS)


def downgrade() -> None:
    op.execute("DELETE FROM finance_alerts WHERE kind = 'settlement_blocked'")
    with op.batch_alter_table("finance_alerts") as batch:
        batch.drop_constraint("ck_finance_alerts_kind", type_="check")
        batch.create_check_constraint("ck_finance_alerts_kind", OLD_KINDS)
        batch.alter_column("kind", type_=sa.String(16), existing_type=sa.String(20), existing_nullable=False)
    op.drop_index("uq_deal_claims_open", table_name="deal_claims")
    op.drop_table("deal_claims")
    with op.batch_alter_table("shipments") as batch:
        batch.drop_column("claim_window_ends_at")
        batch.drop_column("delivered_at")
        batch.drop_column("arrived_at")
