"""Shipments and shipping documents

Revision ID: 0051_shipments
Revises: 0050_inspections
Create Date: 2026-11-28

M5 · S11, CX-117 (A-086); docs/04_data_model.md → "Shipments and shipping documents (0051)".

* new ``shipments`` (one booking per deal, in Corridor One X's name).
* new ``shipping_documents`` (invoice, packing list, B/L, insurance per leg;
  generated text or an uploaded file, with the validator's checks).

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0051_shipments"
down_revision: Union[str, None] = "0050_inspections"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shipments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("booked_in_name_of", sa.String(200), nullable=False),
        sa.Column("carrier", sa.String(100), nullable=False),
        sa.Column("booking_ref", sa.String(60), nullable=False),
        sa.Column("vessel", sa.String(100), nullable=False),
        sa.Column("voyage", sa.String(40), nullable=False),
        sa.Column("port_of_loading", sa.String(100), nullable=False),
        sa.Column("port_of_discharge", sa.String(100), nullable=False),
        sa.Column("etd", sa.Date(), nullable=False),
        sa.Column("eta", sa.Date(), nullable=False),
        sa.Column("booked_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("shipped_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("eta >= etd", name="ck_shipments_eta"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_shipments_deal_id"),
        sa.ForeignKeyConstraint(["booked_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_shipments_booked_by"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("deal_id", name="uq_shipments_deal_id"),
    )
    op.create_table(
        "shipping_documents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("leg", sa.String(6), nullable=False),
        sa.Column("source", sa.String(10), nullable=False),
        sa.Column("number", sa.String(60), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("storage_key", sa.String(300), nullable=True),
        sa.Column("filename", sa.String(300), nullable=True),
        sa.Column("content_sha256", sa.String(64), nullable=False),
        sa.Column("fields", sa.JSON(), nullable=True),
        sa.Column("checks", sa.JSON(), nullable=True),
        sa.Column("passed", sa.Boolean(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('commercial_invoice', 'packing_list', 'bill_of_lading', 'insurance')", name="ck_shipping_documents_kind"
        ),
        sa.CheckConstraint("leg IN ('buyer', 'seller')", name="ck_shipping_documents_leg"),
        sa.CheckConstraint(
            "(source = 'generated' AND body IS NOT NULL AND storage_key IS NULL) OR "
            "(source = 'uploaded' AND storage_key IS NOT NULL AND body IS NULL)",
            name="ck_shipping_documents_source",
        ),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_shipping_documents_deal_id"),
        sa.ForeignKeyConstraint(["created_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_shipping_documents_created_by"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("deal_id", "kind", "leg", name="uq_shipping_documents_kind_leg"),
    )


def downgrade() -> None:
    op.drop_table("shipping_documents")
    op.drop_table("shipments")
