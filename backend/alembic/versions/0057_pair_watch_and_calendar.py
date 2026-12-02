"""Pair watch, approach reports, circumvention flag and the compliance calendar

Revision ID: 0057_pair_watch_and_calendar
Revises: 0056_close_and_ratings
Create Date: 2026-12-02

M6 · S14, CX-127, CX-128 (A-088); docs/04_data_model.md → "Pair watch and the compliance calendar (0057)".

* new ``pair_watches``, ``approach_reports`` and ``obligations``.
* ``businesses.circumvention_flagged_at``, ``circumvention_note``.
* ``business_documents.expires_on``, set by the reviewer.
* ``trade_settings`` gains ``reorder_cycle_days`` (90) and ``report_credit``
  (5), both placeholders.

No existing rows change. Reversible; the downgrade drops the new tables and
forgets flags and expiry dates.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0057_pair_watch_and_calendar"
down_revision: Union[str, None] = "0056_close_and_ratings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

KINDS = "kind IN ('merchanting_clock', 'document_expiry', 'sanctions_rescreen', 'licence_renewal', 'bank_report', 'other')"
ROLES = ("owner_role IN ('super_admin', 'reviewer', 'trade_desk', 'desk_manager', 'finance', 'finance_manager', "
         "'logistics')")


def _when(**kw):
    return {"sqlite_where": sa.text(kw["where"]), "postgresql_where": sa.text(kw["where"])}


def upgrade() -> None:
    op.create_table(
        "pair_watches",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("buyer_business_id", sa.Uuid(), nullable=False),
        sa.Column("seller_business_id", sa.Uuid(), nullable=False),
        sa.Column("deals_closed", sa.Integer(), nullable=False),
        sa.Column("last_closed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("flagged_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_by", sa.Uuid(), nullable=True),
        sa.Column("note", sa.String(300), nullable=True),
        sa.CheckConstraint("status IN ('open', 'contacted', 'dismissed')", name="ck_pair_watches_status"),
        sa.CheckConstraint("status = 'open' OR (resolved_at IS NOT NULL AND note IS NOT NULL)",
                           name="ck_pair_watches_resolved"),
        sa.ForeignKeyConstraint(["buyer_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_pair_watches_buyer_business_id"),
        sa.ForeignKeyConstraint(["seller_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_pair_watches_seller_business_id"),
        sa.ForeignKeyConstraint(["resolved_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_pair_watches_resolved_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_pair_watches_open", "pair_watches", ["buyer_business_id", "seller_business_id"], unique=True,
                    **_when(where="status = 'open'"))
    op.create_table(
        "approach_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("reporter_business_id", sa.Uuid(), nullable=False),
        sa.Column("reported_business_id", sa.Uuid(), nullable=False),
        sa.Column("reported_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("description", sa.String(2000), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("decision_note", sa.String(300), nullable=True),
        sa.Column("credited", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('open', 'confirmed', 'rejected')", name="ck_approach_reports_status"),
        sa.CheckConstraint("status = 'open' OR (decided_at IS NOT NULL AND decision_note IS NOT NULL)",
                           name="ck_approach_reports_decided"),
        sa.CheckConstraint("reporter_business_id <> reported_business_id", name="ck_approach_reports_two_parties"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_approach_reports_deal_id"),
        sa.ForeignKeyConstraint(["reporter_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_approach_reports_reporter_business_id"),
        sa.ForeignKeyConstraint(["reported_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_approach_reports_reported_business_id"),
        sa.ForeignKeyConstraint(["reported_by_user_id"], ["users.id"], ondelete="SET NULL",
                                name="fk_approach_reports_reported_by_user_id"),
        sa.ForeignKeyConstraint(["decided_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_approach_reports_decided_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_approach_reports_status", "approach_reports", ["status", "created_at"])
    op.create_table(
        "obligations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("subject", sa.String(200), nullable=False),
        sa.Column("source_type", sa.String(30), nullable=True),
        sa.Column("source_id", sa.String(64), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("owner_role", sa.String(20), nullable=False),
        sa.Column("recurrence", sa.String(10), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("alerted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("done_by", sa.Uuid(), nullable=True),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(KINDS, name="ck_obligations_kind"),
        sa.CheckConstraint("status IN ('open', 'done', 'cancelled')", name="ck_obligations_status"),
        sa.CheckConstraint("recurrence IN ('none', 'monthly', 'quarterly', 'yearly')", name="ck_obligations_recurrence"),
        sa.CheckConstraint(ROLES, name="ck_obligations_owner_role"),
        sa.CheckConstraint("(source_type IS NULL) = (source_id IS NULL)", name="ck_obligations_source"),
        sa.CheckConstraint("status <> 'done' OR done_at IS NOT NULL", name="ck_obligations_done"),
        sa.ForeignKeyConstraint(["done_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_obligations_done_by"),
        sa.ForeignKeyConstraint(["created_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_obligations_created_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_obligations_due", "obligations", ["status", "due_on"])
    op.create_index("uq_obligations_source", "obligations", ["source_type", "source_id", "due_on"], unique=True,
                    **_when(where="source_type IS NOT NULL"))
    op.add_column("businesses", sa.Column("circumvention_flagged_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("businesses", sa.Column("circumvention_note", sa.String(300), nullable=True))
    op.add_column("business_documents", sa.Column("expires_on", sa.Date(), nullable=True))
    settings = sa.table("trade_settings", sa.column("key", sa.String), sa.column("value", sa.Numeric(12, 4)),
                        sa.column("is_placeholder", sa.Boolean))
    op.bulk_insert(settings, [
        {"key": "reorder_cycle_days", "value": Decimal(90), "is_placeholder": True},
        {"key": "report_credit", "value": Decimal(5), "is_placeholder": True},
    ])


def downgrade() -> None:
    op.execute("DELETE FROM trade_settings WHERE key IN ('reorder_cycle_days', 'report_credit')")
    with op.batch_alter_table("business_documents") as batch:
        batch.drop_column("expires_on")
    with op.batch_alter_table("businesses") as batch:
        batch.drop_column("circumvention_note")
        batch.drop_column("circumvention_flagged_at")
    op.drop_index("uq_obligations_source", table_name="obligations")
    op.drop_index("ix_obligations_due", table_name="obligations")
    op.drop_table("obligations")
    op.drop_index("ix_approach_reports_status", table_name="approach_reports")
    op.drop_table("approach_reports")
    op.drop_index("uq_pair_watches_open", table_name="pair_watches")
    op.drop_table("pair_watches")
