"""Security log and unusual-activity alerts

Revision ID: 0048_security_log
Revises: 0047_escrow_and_clocks
Create Date: 2026-11-28

Ops lane of M5 · S10, CX-056, CX-046 (A-085); docs/04_data_model.md →
"Security log and alerts (0048)".

* new ``security_events`` (refusals, rate limits, downloads): never updated;
  a row younger than 180 days can't be deleted (trigger on both databases).
* new ``security_alerts`` (one per check, subject and hour).

No existing rows change. Reversible.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0048_security_log"
down_revision: Union[str, None] = "0047_escrow_and_clocks"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# A copy, not an import: a migration never changes when the app does.
SQLITE_GUARD = [
    "CREATE TRIGGER trg_security_events_no_update BEFORE UPDATE ON security_events "
    "BEGIN SELECT RAISE(ABORT, 'security_log_insert_only'); END",
    "CREATE TRIGGER trg_security_events_keep_floor BEFORE DELETE ON security_events "
    "WHEN OLD.created_at > datetime('now', '-180 days') "
    "BEGIN SELECT RAISE(ABORT, 'security_log_retention_floor'); END",
]
POSTGRES_GUARD = [
    "CREATE FUNCTION security_log_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
    "IF TG_OP = 'UPDATE' THEN "
    "RAISE EXCEPTION 'security_log_insert_only' USING ERRCODE = 'integrity_constraint_violation'; END IF; "
    "IF OLD.created_at > now() - interval '180 days' THEN "
    "RAISE EXCEPTION 'security_log_retention_floor' USING ERRCODE = 'integrity_constraint_violation'; END IF; "
    "RETURN OLD; END $$",
    "CREATE TRIGGER trg_security_events_guard BEFORE UPDATE OR DELETE ON security_events "
    "FOR EACH ROW EXECUTE FUNCTION security_log_guard()",
]


def upgrade() -> None:
    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("actor_type", sa.String(10), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("method", sa.String(8), nullable=False),
        sa.Column("route", sa.String(200), nullable=False),
        sa.Column("status", sa.SmallInteger(), nullable=False),
        sa.Column("ip_prefix", sa.String(64), nullable=True),
        sa.Column("request_id", sa.String(64), nullable=True),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('access_denied', 'rate_limited', 'download')", name="ck_security_events_kind"),
        sa.CheckConstraint("actor_type IN ('user', 'admin', 'anonymous')", name="ck_security_events_actor_type"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_security_events_created_at", "security_events", ["created_at"])
    op.create_index("ix_security_events_actor", "security_events", ["actor_type", "actor_id", "created_at"])
    for sql in POSTGRES_GUARD if op.get_bind().dialect.name == "postgresql" else SQLITE_GUARD:
        op.execute(sql)
    op.create_table(
        "security_alerts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("check_name", sa.String(24), nullable=False),
        sa.Column("subject", sa.String(60), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("threshold", sa.Integer(), nullable=False),
        sa.Column("message", sa.String(300), nullable=False),
        sa.Column("emailed", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "check_name IN ('failed_logins', 'failed_logins_account', 'refusals', 'reveals', 'downloads')",
            name="ck_security_alerts_check",
        ),
        sa.ForeignKeyConstraint(["acknowledged_by"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_security_alerts_acknowledged_by"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("check_name", "subject", "window_start", name="uq_security_alerts_window"),
    )
    op.create_index("ix_security_alerts_open", "security_alerts", ["acknowledged_at", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_security_alerts_open", table_name="security_alerts")
    op.drop_table("security_alerts")
    op.drop_index("ix_security_events_actor", table_name="security_events")
    op.drop_index("ix_security_events_created_at", table_name="security_events")
    op.drop_table("security_events")  # its triggers go with it
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP FUNCTION IF EXISTS security_log_guard()")
