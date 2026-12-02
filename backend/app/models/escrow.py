"""Escrow releases and merchanting clocks (M5 · S10, CX-113, CX-114, A-084).

On escrow terms the buyer's money is held (``buyer_escrow``) and applied to
the sale in two releases: the first at shipment, the second, the retention
share, at acceptance. A release is an instruction finance requests and two
people approve: one from finance (a finance manager) and one from
logistics, neither the requester. Nothing is posted until both have.

Merchanting rules time two things per deal: completion (from the
contracts taking effect) and outlay (from Corridor One X's first payment to
the seller). Finance is alerted a month before each deadline; a deadline
missed is a default, and the second default in twelve months raises an
alert of its own."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime

RELEASE_STATUSES = ("requested", "released", "rejected")
APPROVER_SIDES = ("finance", "logistics")
CLOCK_KINDS = ("completion", "outlay")
def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


ALERT_KINDS = ("deadline_near", "deadline_missed", "second_default", "settlement_blocked", "close_blocked")


class EscrowRelease(Base):
    __tablename__ = "escrow_releases"
    __table_args__ = (
        # One live request per deal and stage.
        Index(
            "uq_escrow_releases_live", "deal_id", "stage", unique=True,
            sqlite_where=text("status <> 'rejected'"), postgresql_where=text("status <> 'rejected'"),
        ),
        CheckConstraint("stage IN (1, 2)", name="ck_escrow_releases_stage"),
        CheckConstraint("status IN ('requested', 'released', 'rejected')", name="ck_escrow_releases_status"),
        CheckConstraint("amount_minor > 0", name="ck_escrow_releases_amount"),
        CheckConstraint("status <> 'released' OR released_at IS NOT NULL", name="ck_escrow_releases_released_at"),
        CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_escrow_releases_rejected"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_escrow_releases_deal_id"), nullable=False
    )
    #: 1: at shipment; 2: the retention share, at acceptance.
    stage: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="requested")
    requested_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_escrow_releases_requested_by"), nullable=True
    )
    requested_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    released_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    rejected_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)


class ReleaseApproval(Base):
    """One person's approval of a release, for one side. Insert only in practice."""

    __tablename__ = "release_approvals"
    __table_args__ = (
        UniqueConstraint("release_id", "side", name="uq_release_approvals_side"),
        UniqueConstraint("release_id", "admin_id", name="uq_release_approvals_person"),
        CheckConstraint("side IN ('finance', 'logistics')", name="ck_release_approvals_side"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    release_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("escrow_releases.id", ondelete="RESTRICT", name="fk_release_approvals_release_id"), nullable=False
    )
    side: Mapped[str] = mapped_column(String(10), nullable=False)
    admin_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_release_approvals_admin_id"), nullable=False
    )
    note: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class MerchantingClock(Base):
    __tablename__ = "merchanting_clocks"
    __table_args__ = (
        UniqueConstraint("deal_id", "kind", name="uq_merchanting_clocks_deal_kind"),
        Index("ix_merchanting_clocks_open", "completed_at", "deadline_at"),
        CheckConstraint("kind IN ('completion', 'outlay')", name="ck_merchanting_clocks_kind"),
        CheckConstraint("deadline_at > started_at", name="ck_merchanting_clocks_deadline"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_merchanting_clocks_deal_id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    deadline_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    #: Finance was told the deadline is a month away.
    warned_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    #: The deadline passed with the clock still running: a default.
    defaulted_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class FinanceAlert(Base):
    __tablename__ = "finance_alerts"
    __table_args__ = (
        Index("ix_finance_alerts_open", "acknowledged_at", "created_at"),
        CheckConstraint(_in("kind", ALERT_KINDS), name="ck_finance_alerts_kind"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    deal_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_finance_alerts_deal_id"), nullable=True
    )
    message: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    acknowledged_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_finance_alerts_acknowledged_by"), nullable=True
    )
