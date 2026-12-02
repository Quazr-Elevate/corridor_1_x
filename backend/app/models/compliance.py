"""Pair watch, approach reports and the compliance calendar (M6 · S14,
CX-127, CX-128, A-088)."""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, ForeignKey, Index, Integer, String, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime

PAIR_WATCH_STATUSES = ("open", "contacted", "dismissed")
REPORT_STATUSES = ("open", "confirmed", "rejected")
#: Generated: merchanting_clock, document_expiry, sanctions_rescreen. Entered by staff: the rest.
OBLIGATION_KINDS = ("merchanting_clock", "document_expiry", "sanctions_rescreen", "licence_renewal", "bank_report",
                    "other")
GENERATED_KINDS = ("merchanting_clock", "document_expiry", "sanctions_rescreen")
OBLIGATION_STATUSES = ("open", "done", "cancelled")
RECURRENCES = ("none", "monthly", "quarterly", "yearly")
OWNER_ROLES = ("super_admin", "reviewer", "trade_desk", "desk_manager", "finance", "finance_manager", "logistics")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class PairWatch(Base):
    """A buyer and seller who traded through Corridor One X and have gone
    quiet past the reorder cycle (CX-127). For the desk to follow up; it
    changes nothing on its own."""

    __tablename__ = "pair_watches"
    __table_args__ = (
        Index("uq_pair_watches_open", "buyer_business_id", "seller_business_id", unique=True,
              sqlite_where=text("status = 'open'"), postgresql_where=text("status = 'open'")),
        CheckConstraint(_in("status", PAIR_WATCH_STATUSES), name="ck_pair_watches_status"),
        CheckConstraint("status = 'open' OR (resolved_at IS NOT NULL AND note IS NOT NULL)",
                        name="ck_pair_watches_resolved"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    buyer_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_pair_watches_buyer_business_id"), nullable=False
    )
    seller_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_pair_watches_seller_business_id"), nullable=False
    )
    deals_closed: Mapped[int] = mapped_column(Integer, nullable=False)
    last_closed_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="open")
    flagged_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_pair_watches_resolved_by"), nullable=True
    )
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)


class ApproachReport(Base):
    """A trader's report that the other side of a deal approached it to trade
    directly (CX-127). Confirmed by a desk manager, it earns the reporter
    credits and flags the other company."""

    __tablename__ = "approach_reports"
    __table_args__ = (
        Index("ix_approach_reports_status", "status", "created_at"),
        CheckConstraint(_in("status", REPORT_STATUSES), name="ck_approach_reports_status"),
        CheckConstraint("status = 'open' OR (decided_at IS NOT NULL AND decision_note IS NOT NULL)",
                        name="ck_approach_reports_decided"),
        CheckConstraint("reporter_business_id <> reported_business_id", name="ck_approach_reports_two_parties"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_approach_reports_deal_id"), nullable=False
    )
    reporter_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_approach_reports_reporter_business_id"),
        nullable=False,
    )
    reported_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_approach_reports_reported_business_id"),
        nullable=False,
    )
    reported_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL", name="fk_approach_reports_reported_by_user_id"), nullable=True
    )
    description: Mapped[str] = mapped_column(String(2000), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="open")
    decided_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_approach_reports_decided_by"), nullable=True
    )
    decision_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    #: Credits given to the reporter on confirmation.
    credited: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class Obligation(Base):
    """Something that must be done by a date, with the role that owns it
    (CX-128). Generated ones point at their source, so the sweep never adds
    one twice; a recurring one makes the next when it is done."""

    __tablename__ = "obligations"
    __table_args__ = (
        Index("ix_obligations_due", "status", "due_on"),
        Index("uq_obligations_source", "source_type", "source_id", "due_on", unique=True,
              sqlite_where=text("source_type IS NOT NULL"), postgresql_where=text("source_type IS NOT NULL")),
        CheckConstraint(_in("kind", OBLIGATION_KINDS), name="ck_obligations_kind"),
        CheckConstraint(_in("status", OBLIGATION_STATUSES), name="ck_obligations_status"),
        CheckConstraint(_in("recurrence", RECURRENCES), name="ck_obligations_recurrence"),
        CheckConstraint(_in("owner_role", OWNER_ROLES), name="ck_obligations_owner_role"),
        CheckConstraint("(source_type IS NULL) = (source_id IS NULL)", name="ck_obligations_source"),
        CheckConstraint("status <> 'done' OR done_at IS NOT NULL", name="ck_obligations_done"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    source_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    source_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    due_on: Mapped[date] = mapped_column(Date, nullable=False)
    owner_role: Mapped[str] = mapped_column(String(20), nullable=False)
    recurrence: Mapped[str] = mapped_column(String(10), nullable=False, default="none")
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="open")
    #: First shown as due within the alert window.
    alerted_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    done_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    done_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_obligations_done_by"), nullable=True
    )
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_obligations_created_by"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
