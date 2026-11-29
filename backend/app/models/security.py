"""The security log and the alerts raised from it (CX-056, CX-046, A-085).

``security_events`` keeps what the access log alone would lose after the
platform's log window: refused requests (403), rate-limited ones (429) and
document downloads. Sign-ins live in ``auth_events`` and admin decisions in
``admin_actions``. A row is never changed, and none younger than the
CERT-In floor of 180 days can be deleted (a trigger on both databases)."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    DDL,
    JSON,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    Uuid,
    event,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime

#: CERT-In: logs are kept for at least 180 days. Neither a setting nor a
#: purge can go below it.
RETENTION_FLOOR_DAYS = 180
EVENT_KINDS = ("access_denied", "rate_limited", "download")
ALERT_CHECKS = ("failed_logins", "failed_logins_account", "refusals", "reveals", "downloads")


class SecurityEvent(Base):
    __tablename__ = "security_events"
    __table_args__ = (
        Index("ix_security_events_created_at", "created_at"),
        Index("ix_security_events_actor", "actor_type", "actor_id", "created_at"),
        CheckConstraint("kind IN ('access_denied', 'rate_limited', 'download')", name="ck_security_events_kind"),
        CheckConstraint("actor_type IN ('user', 'admin', 'anonymous')", name="ck_security_events_actor_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    actor_type: Mapped[str] = mapped_column(String(10), nullable=False)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    method: Mapped[str] = mapped_column(String(8), nullable=False)
    #: The route's template (``/v1/admin/docs/{doc_id}/file``), never the
    #: filled-in path, so no identifier or query string is kept.
    route: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    ip_prefix: Mapped[str | None] = mapped_column(String(64), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    #: For a download, what was opened: ``{"document": "kyb", "id": …}``.
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class SecurityAlert(Base):
    __tablename__ = "security_alerts"
    __table_args__ = (
        # One alert per check, subject and hour, however often the job runs.
        UniqueConstraint("check_name", "subject", "window_start", name="uq_security_alerts_window"),
        Index("ix_security_alerts_open", "acknowledged_at", "created_at"),
        CheckConstraint(
            "check_name IN ('failed_logins', 'failed_logins_account', 'refusals', 'reveals', 'downloads')",
            name="ck_security_alerts_check",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    check_name: Mapped[str] = mapped_column(String(24), nullable=False)
    #: ``all``, ``user:<id>`` or ``admin:<id>``.
    subject: Mapped[str] = mapped_column(String(60), nullable=False)
    window_start: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    count: Mapped[int] = mapped_column(Integer, nullable=False)
    threshold: Mapped[int] = mapped_column(Integer, nullable=False)
    message: Mapped[str] = mapped_column(String(300), nullable=False)
    emailed: Mapped[bool] = mapped_column(nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    acknowledged_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_security_alerts_acknowledged_by"), nullable=True
    )


def security_log_guard_sql(dialect: str) -> list[str]:
    """No update ever; no delete of a row younger than the floor. For schemas
    built from the models (tests); migration 0048 has its own copy."""
    days = RETENTION_FLOOR_DAYS
    if dialect == "sqlite":
        return [
            "CREATE TRIGGER trg_security_events_no_update BEFORE UPDATE ON security_events "
            "BEGIN SELECT RAISE(ABORT, 'security_log_insert_only'); END",
            "CREATE TRIGGER trg_security_events_keep_floor BEFORE DELETE ON security_events "
            f"WHEN OLD.created_at > datetime('now', '-{days} days') "
            "BEGIN SELECT RAISE(ABORT, 'security_log_retention_floor'); END",
        ]
    return [
        "CREATE FUNCTION security_log_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
        "IF TG_OP = 'UPDATE' THEN "
        "RAISE EXCEPTION 'security_log_insert_only' USING ERRCODE = 'integrity_constraint_violation'; END IF; "
        f"IF OLD.created_at > now() - interval '{days} days' THEN "
        "RAISE EXCEPTION 'security_log_retention_floor' USING ERRCODE = 'integrity_constraint_violation'; END IF; "
        "RETURN OLD; END $$",
        "CREATE TRIGGER trg_security_events_guard BEFORE UPDATE OR DELETE ON security_events "
        "FOR EACH ROW EXECUTE FUNCTION security_log_guard()",
    ]


for _dialect in ("sqlite", "postgresql"):
    for _sql in security_log_guard_sql(_dialect):
        event.listen(SecurityEvent.__table__, "after_create", DDL(_sql).execute_if(dialect=_dialect))
