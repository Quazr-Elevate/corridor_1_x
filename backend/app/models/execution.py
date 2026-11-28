"""Production and shipment risk (M5 · S11, CX-115, A-086).

The seller tells Corridor One X when the goods will be ready. A ready date
after the purchase contract's latest shipment date puts the shipment at
risk: the seller then has a few days to give force-majeure notice, and if
none comes, that absence is recorded as evidence for any later claim."""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    Date,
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


class ProductionUpdate(Base):
    __tablename__ = "production_updates"
    __table_args__ = (Index("ix_production_updates_deal", "deal_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_production_updates_deal_id"), nullable=False
    )
    ready_date: Mapped[date] = mapped_column(Date, nullable=False)
    #: Read by the desk only, after the leak filter; held ones wait for review.
    note: Mapped[str] = mapped_column(String(1000), nullable=False)
    flags: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    author_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL", name="fk_production_updates_author_user_id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class ShipmentRisk(Base):
    """One open risk per deal; a later ready date inside the window clears it."""

    __tablename__ = "shipment_risks"
    __table_args__ = (
        Index("uq_shipment_risks_open", "deal_id", unique=True,
              sqlite_where=text("cleared_at IS NULL"), postgresql_where=text("cleared_at IS NULL")),
        CheckConstraint("ready_date > latest_shipment", name="ck_shipment_risks_late"),
        CheckConstraint("notice_due_at > flagged_at", name="ck_shipment_risks_due"),
        CheckConstraint("(notice_filed_at IS NULL) = (notice_reason IS NULL)", name="ck_shipment_risks_notice"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_shipment_risks_deal_id"), nullable=False
    )
    update_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("production_updates.id", ondelete="RESTRICT", name="fk_shipment_risks_update_id"),
        nullable=False,
    )
    ready_date: Mapped[date] = mapped_column(Date, nullable=False)
    latest_shipment: Mapped[date] = mapped_column(Date, nullable=False)
    flagged_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    notice_due_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    notice_filed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    notice_reason: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    #: The deadline passed with no notice: kept as evidence.
    notice_missed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    cleared_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


INSPECTION_STATUSES = ("booked", "passed", "failed", "confirmed")


class Inspection(Base):
    """One pre-shipment inspection (CX-116). Attempt 2 exists only after
    attempt 1 failed, and the seller pays for it (recorded only)."""

    __tablename__ = "inspections"
    __table_args__ = (
        UniqueConstraint("deal_id", "attempt", name="uq_inspections_deal_attempt"),
        CheckConstraint("attempt IN (1, 2)", name="ck_inspections_attempt"),
        CheckConstraint("status IN ('booked', 'passed', 'failed', 'confirmed')", name="ck_inspections_status"),
        CheckConstraint("attempt = 1 OR (reinspection_fee_minor > 0 AND reinspection_fee_currency IS NOT NULL)",
                        name="ck_inspections_reinspection_fee"),
        CheckConstraint("status = 'booked' OR (certificate_key IS NOT NULL AND results IS NOT NULL)",
                        name="ck_inspections_result"),
        CheckConstraint(
            "status <> 'confirmed' OR (container_nos IS NOT NULL AND seal_nos IS NOT NULL AND retained_seal_no IS NOT NULL)",
            name="ck_inspections_confirmed",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_inspections_deal_id"), nullable=False
    )
    attempt: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    #: From the purchase contract, so the agency can't drift from what was signed.
    agency: Mapped[str] = mapped_column(String(100), nullable=False)
    inspection_point: Mapped[str] = mapped_column(String(100), nullable=False)
    scheduled_for: Mapped[date] = mapped_column(Date, nullable=False)
    ready_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="booked")
    reinspection_fee_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    reinspection_fee_currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    certificate_key: Mapped[str | None] = mapped_column(String(300), nullable=True)
    certificate_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    certificate_filename: Mapped[str | None] = mapped_column(String(300), nullable=True)
    #: [{"parameter_id", "name", "value", "limit", "operator", "meets"}], worked out by the server.
    results: Mapped[list | None] = mapped_column(JSON, nullable=True)
    container_nos: Mapped[list | None] = mapped_column(JSON, nullable=True)
    seal_nos: Mapped[list | None] = mapped_column(JSON, nullable=True)
    retained_seal_no: Mapped[str | None] = mapped_column(String(40), nullable=True)
    booked_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_inspections_booked_by"), nullable=True
    )
    booked_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    resulted_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
