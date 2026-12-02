"""Data retention: the KYB retention setting and the clean-up run log

Revision ID: 0058_retention
Revises: 0057_pair_watch_and_calendar
Create Date: 2026-12-02

M6 · S14, CX-057, CX-015 (A-088, A-090); docs/04_data_model.md → "Data retention (0058)".

* new ``retention_runs``: one row per clean-up run, with what it deleted.
* ``trade_settings`` gains ``kyb_retention_years`` (5, placeholder: to confirm with counsel).
* KYB documents of accounts already closed stop holding their numbers'
  uniqueness (``value_unique`` false), as closing an account now does: the
  documents stay until the retention ends, and the numbers can register again.

Reversible; the downgrade drops the run log and the setting. The uniqueness
flag isn't restored: those documents were deleted outright before 0058, so
none of them should exist on a database that never ran it.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0058_retention"
down_revision: Union[str, None] = "0057_pair_watch_and_calendar"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "retention_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("kyb_retention_years", sa.Integer(), nullable=False),
        sa.Column("kyb_documents_deleted", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("certificates_deleted", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("branding_cleared", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("photos_cleared", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("orphans_deleted", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("file_errors", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("note", sa.String(300), nullable=True),
        sa.CheckConstraint(
            "kyb_documents_deleted >= 0 AND certificates_deleted >= 0 AND branding_cleared >= 0 "
            "AND photos_cleared >= 0 AND orphans_deleted >= 0 AND file_errors >= 0",
            name="ck_retention_runs_counts",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_retention_runs_started", "retention_runs", ["started_at"])
    settings = sa.table("trade_settings", sa.column("key", sa.String), sa.column("value", sa.Numeric(12, 4)),
                        sa.column("is_placeholder", sa.Boolean))
    op.bulk_insert(settings, [{"key": "kyb_retention_years", "value": Decimal(5), "is_placeholder": True}])
    op.execute("UPDATE business_documents SET value_unique = false WHERE business_id IN "
               "(SELECT id FROM businesses WHERE deleted_at IS NOT NULL)")


def downgrade() -> None:
    op.execute("DELETE FROM trade_settings WHERE key = 'kyb_retention_years'")
    op.drop_index("ix_retention_runs_started", table_name="retention_runs")
    op.drop_table("retention_runs")
