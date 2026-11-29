"""Document releases

Revision ID: 0052_document_releases
Revises: 0051_shipments
Create Date: 2026-11-28

M5 · S12, CX-120 (A-087); docs/04_data_model.md → "Document releases (0052)".

* new ``document_releases`` (one live per deal) and
  ``document_release_approvals`` (one finance and one logistics approval,
  two people).

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0052_document_releases"
down_revision: Union[str, None] = "0051_shipments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LIVE = sa.text("status <> 'rejected'")


def upgrade() -> None:
    op.create_table(
        "document_releases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=True),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejected_reason", sa.String(300), nullable=True),
        sa.CheckConstraint("status IN ('requested', 'sent', 'rejected')", name="ck_document_releases_status"),
        sa.CheckConstraint("status <> 'sent' OR sent_at IS NOT NULL", name="ck_document_releases_sent_at"),
        sa.CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_document_releases_rejected"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_document_releases_deal_id"),
        sa.ForeignKeyConstraint(["requested_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_document_releases_requested_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_document_releases_live", "document_releases", ["deal_id"], unique=True,
                    sqlite_where=LIVE, postgresql_where=LIVE)
    op.create_table(
        "document_release_approvals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("release_id", sa.Uuid(), nullable=False),
        sa.Column("side", sa.String(10), nullable=False),
        sa.Column("admin_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("side IN ('finance', 'logistics')", name="ck_document_release_approvals_side"),
        sa.ForeignKeyConstraint(["release_id"], ["document_releases.id"], ondelete="RESTRICT",
                                name="fk_document_release_approvals_release_id"),
        sa.ForeignKeyConstraint(["admin_id"], ["admin_users.id"], ondelete="RESTRICT",
                                name="fk_document_release_approvals_admin_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("release_id", "side", name="uq_document_release_approvals_side"),
        sa.UniqueConstraint("release_id", "admin_id", name="uq_document_release_approvals_person"),
    )


def downgrade() -> None:
    op.drop_table("document_release_approvals")
    op.drop_index("uq_document_releases_live", table_name="document_releases")
    op.drop_table("document_releases")
