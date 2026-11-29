"""Production updates and shipment risk

Revision ID: 0049_production
Revises: 0048_security_log
Create Date: 2026-11-28

M5 · S11, CX-115 (A-086); docs/04_data_model.md → "Production and shipment risk (0049)".

* new ``production_updates`` and ``shipment_risks`` (one open per deal).
* ``trade_settings`` gains ``force_majeure_notice_days`` (7, placeholder).

No existing rows change. Reversible.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0049_production"
down_revision: Union[str, None] = "0048_security_log"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OPEN = sa.text("cleared_at IS NULL")


def upgrade() -> None:
    op.create_table(
        "production_updates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("ready_date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(1000), nullable=False),
        sa.Column("flags", sa.JSON(), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_production_updates_deal_id"),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"], ondelete="SET NULL",
                                name="fk_production_updates_author_user_id"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_production_updates_deal", "production_updates", ["deal_id", "created_at"])
    op.create_table(
        "shipment_risks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("update_id", sa.Uuid(), nullable=False),
        sa.Column("ready_date", sa.Date(), nullable=False),
        sa.Column("latest_shipment", sa.Date(), nullable=False),
        sa.Column("flagged_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notice_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notice_filed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notice_reason", sa.String(1000), nullable=True),
        sa.Column("notice_missed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("ready_date > latest_shipment", name="ck_shipment_risks_late"),
        sa.CheckConstraint("notice_due_at > flagged_at", name="ck_shipment_risks_due"),
        sa.CheckConstraint("(notice_filed_at IS NULL) = (notice_reason IS NULL)", name="ck_shipment_risks_notice"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_shipment_risks_deal_id"),
        sa.ForeignKeyConstraint(["update_id"], ["production_updates.id"], ondelete="RESTRICT",
                                name="fk_shipment_risks_update_id"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_shipment_risks_open", "shipment_risks", ["deal_id"], unique=True,
                    sqlite_where=OPEN, postgresql_where=OPEN)
    settings = sa.table("trade_settings", sa.column("key", sa.String), sa.column("value", sa.Numeric(12, 4)),
                        sa.column("is_placeholder", sa.Boolean))
    op.bulk_insert(settings, [{"key": "force_majeure_notice_days", "value": Decimal(7), "is_placeholder": True}])


def downgrade() -> None:
    op.execute("DELETE FROM trade_settings WHERE key = 'force_majeure_notice_days'")
    op.drop_index("uq_shipment_risks_open", table_name="shipment_risks")
    op.drop_table("shipment_risks")
    op.drop_index("ix_production_updates_deal", table_name="production_updates")
    op.drop_table("production_updates")
