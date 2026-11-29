"""Pre-shipment inspections

Revision ID: 0050_inspections
Revises: 0049_production
Create Date: 2026-11-28

M5 · S11, CX-116 (A-086); docs/04_data_model.md → "Inspections (0050)".

* new ``inspections`` (attempts 1 and 2 per deal; the second carries the
  seller's re-inspection fee).

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0050_inspections"
down_revision: Union[str, None] = "0049_production"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "inspections",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("attempt", sa.SmallInteger(), nullable=False),
        sa.Column("agency", sa.String(100), nullable=False),
        sa.Column("inspection_point", sa.String(100), nullable=False),
        sa.Column("scheduled_for", sa.Date(), nullable=False),
        sa.Column("ready_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("reinspection_fee_minor", sa.BigInteger(), nullable=True),
        sa.Column("reinspection_fee_currency", sa.String(3), nullable=True),
        sa.Column("certificate_key", sa.String(300), nullable=True),
        sa.Column("certificate_sha256", sa.String(64), nullable=True),
        sa.Column("certificate_filename", sa.String(300), nullable=True),
        sa.Column("results", sa.JSON(), nullable=True),
        sa.Column("container_nos", sa.JSON(), nullable=True),
        sa.Column("seal_nos", sa.JSON(), nullable=True),
        sa.Column("retained_seal_no", sa.String(40), nullable=True),
        sa.Column("booked_by", sa.Uuid(), nullable=True),
        sa.Column("booked_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("resulted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("attempt IN (1, 2)", name="ck_inspections_attempt"),
        sa.CheckConstraint("status IN ('booked', 'passed', 'failed', 'confirmed')", name="ck_inspections_status"),
        sa.CheckConstraint("attempt = 1 OR (reinspection_fee_minor > 0 AND reinspection_fee_currency IS NOT NULL)",
                           name="ck_inspections_reinspection_fee"),
        sa.CheckConstraint("status = 'booked' OR (certificate_key IS NOT NULL AND results IS NOT NULL)",
                           name="ck_inspections_result"),
        sa.CheckConstraint(
            "status <> 'confirmed' OR (container_nos IS NOT NULL AND seal_nos IS NOT NULL AND retained_seal_no IS NOT NULL)",
            name="ck_inspections_confirmed",
        ),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_inspections_deal_id"),
        sa.ForeignKeyConstraint(["booked_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_inspections_booked_by"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("deal_id", "attempt", name="uq_inspections_deal_attempt"),
    )


def downgrade() -> None:
    op.drop_table("inspections")
