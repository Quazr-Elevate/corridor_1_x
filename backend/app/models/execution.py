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
    Text,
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


SHIPPING_DOCUMENT_KINDS = ("commercial_invoice", "packing_list", "bill_of_lading", "insurance")


class Shipment(Base):
    """The booking, always in Corridor One X's name (CX-117). One per deal."""

    __tablename__ = "shipments"
    __table_args__ = (
        UniqueConstraint("deal_id", name="uq_shipments_deal_id"),
        CheckConstraint("eta >= etd", name="ck_shipments_eta"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_shipments_deal_id"), nullable=False
    )
    booked_in_name_of: Mapped[str] = mapped_column(String(200), nullable=False)
    carrier: Mapped[str] = mapped_column(String(100), nullable=False)
    booking_ref: Mapped[str] = mapped_column(String(60), nullable=False)
    vessel: Mapped[str] = mapped_column(String(100), nullable=False)
    voyage: Mapped[str] = mapped_column(String(40), nullable=False)
    port_of_loading: Mapped[str] = mapped_column(String(100), nullable=False)
    port_of_discharge: Mapped[str] = mapped_column(String(100), nullable=False)
    etd: Mapped[date] = mapped_column(Date, nullable=False)
    eta: Mapped[date] = mapped_column(Date, nullable=False)
    booked_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_shipments_booked_by"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    shipped_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    #: Discharged at destination; the buyer's claim window runs from here (A-087).
    arrived_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    claim_window_ends_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class ShippingDocument(Base):
    """One document of one leg. ``leg`` is also who may see it: the buyer's
    leg names the buyer and goes to the buyer only, the seller's likewise."""

    __tablename__ = "shipping_documents"
    __table_args__ = (
        UniqueConstraint("deal_id", "kind", "leg", name="uq_shipping_documents_kind_leg"),
        CheckConstraint(
            "kind IN ('commercial_invoice', 'packing_list', 'bill_of_lading', 'insurance')", name="ck_shipping_documents_kind"
        ),
        CheckConstraint("leg IN ('buyer', 'seller')", name="ck_shipping_documents_leg"),
        CheckConstraint(
            "(source = 'generated' AND body IS NOT NULL AND storage_key IS NULL) OR "
            "(source = 'uploaded' AND storage_key IS NOT NULL AND body IS NULL)",
            name="ck_shipping_documents_source",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_shipping_documents_deal_id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    leg: Mapped[str] = mapped_column(String(6), nullable=False)
    source: Mapped[str] = mapped_column(String(10), nullable=False)
    number: Mapped[str] = mapped_column(String(60), nullable=False)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    storage_key: Mapped[str | None] = mapped_column(String(300), nullable=True)
    filename: Mapped[str | None] = mapped_column(String(300), nullable=True)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    #: What logistics read off an uploaded document (B/L parties, containers, insured amount…).
    fields: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    #: [{"rule", "passed", "message"}] from the validator; null for generated documents.
    checks: Mapped[list | None] = mapped_column(JSON, nullable=True)
    passed: Mapped[bool] = mapped_column(nullable=False, default=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_shipping_documents_created_by"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class DocumentRelease(Base):
    """Handing the buyer its title documents (CX-120). Sent only on cleared
    funds and after a finance and a logistics approval by two people, neither
    the requester; until then the buyer can't see its B/L or insurance."""

    __tablename__ = "document_releases"
    __table_args__ = (
        Index("uq_document_releases_live", "deal_id", unique=True,
              sqlite_where=text("status <> 'rejected'"), postgresql_where=text("status <> 'rejected'")),
        CheckConstraint("status IN ('requested', 'sent', 'rejected')", name="ck_document_releases_status"),
        CheckConstraint("status <> 'sent' OR sent_at IS NOT NULL", name="ck_document_releases_sent_at"),
        CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_document_releases_rejected"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_document_releases_deal_id"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="requested")
    requested_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_document_releases_requested_by"), nullable=True
    )
    requested_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    sent_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    rejected_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)


class DocumentReleaseApproval(Base):
    __tablename__ = "document_release_approvals"
    __table_args__ = (
        UniqueConstraint("release_id", "side", name="uq_document_release_approvals_side"),
        UniqueConstraint("release_id", "admin_id", name="uq_document_release_approvals_person"),
        CheckConstraint("side IN ('finance', 'logistics')", name="ck_document_release_approvals_side"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    release_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("document_releases.id", ondelete="RESTRICT", name="fk_document_release_approvals_release_id"),
        nullable=False,
    )
    side: Mapped[str] = mapped_column(String(10), nullable=False)
    admin_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_document_release_approvals_admin_id"),
        nullable=False,
    )
    note: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


#: A claim's rungs (A-088). The open ones hold every unpaid seller payout.
CLAIM_OPEN = ("raised", "review", "survey", "offer", "escalated")
CLAIM_STATUSES = (*CLAIM_OPEN, "settled", "withdrawn")
_OPEN_SQL = "status IN ('raised', 'review', 'survey', 'offer', 'escalated')"


class DealClaim(Base):
    """The buyer's claim on the goods (CX-122, CX-124). One open at a time;
    while it is open the deal is DISPUTED, every unpaid seller payout waits,
    and the amount claimed sits in the ``claim_reserve`` ledger account."""

    __tablename__ = "deal_claims"
    __table_args__ = (
        Index("uq_deal_claims_open", "deal_id", unique=True,
              sqlite_where=text(_OPEN_SQL), postgresql_where=text(_OPEN_SQL)),
        CheckConstraint(
            "status IN ('raised', 'review', 'survey', 'offer', 'escalated', 'settled', 'withdrawn')",
            name="ck_deal_claims_status",
        ),
        CheckConstraint("status <> 'settled' OR (settled_at IS NOT NULL AND settlement_note IS NOT NULL)",
                        name="ck_deal_claims_settled"),
        CheckConstraint("amount_minor IS NULL OR amount_minor > 0", name="ck_deal_claims_amount"),
        CheckConstraint("status <> 'offer' OR offer_minor IS NOT NULL", name="ck_deal_claims_offer"),
        CheckConstraint("settled_minor IS NULL OR settled_minor >= 0", name="ck_deal_claims_settled_minor"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_deal_claims_deal_id"), nullable=False
    )
    reason: Mapped[str] = mapped_column(String(2000), nullable=False)
    raised_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL", name="fk_deal_claims_raised_by_user_id"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="raised")
    #: What the buyer claims, in the sales contract's currency. Null only on claims from before 0055.
    amount_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    offer_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    offer_note: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    #: A finance manager's approval to settle above what the child claims will recover.
    shortfall_limit_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    shortfall_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    shortfall_approved_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_deal_claims_shortfall_approved_by"),
        nullable=True,
    )
    raised_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    settled_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    settled_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    settled_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_deal_claims_settled_by"), nullable=True
    )
    settlement_note: Mapped[str | None] = mapped_column(String(1000), nullable=True)


class ClaimEvidence(Base):
    """A photo or surveyor's report on a claim, from the buyer or the desk."""

    __tablename__ = "claim_evidence"
    __table_args__ = (
        CheckConstraint("kind IN ('photo', 'survey', 'other')", name="ck_claim_evidence_kind"),
        CheckConstraint("(uploaded_by_user_id IS NULL) <> (uploaded_by_admin IS NULL)", name="ck_claim_evidence_uploader"),
        Index("ix_claim_evidence_claim", "claim_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deal_claims.id", ondelete="RESTRICT", name="fk_claim_evidence_claim_id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(300), nullable=False)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL", name="fk_claim_evidence_user"), nullable=True
    )
    uploaded_by_admin: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_claim_evidence_admin"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


class ChildClaim(Base):
    """What Corridor One X recovers for a claim: from the seller under the
    purchase contract (taken off its unpaid payments at settlement) or from
    the insurer (recorded when the insurer pays)."""

    __tablename__ = "child_claims"
    __table_args__ = (
        CheckConstraint("against IN ('seller', 'insurer')", name="ck_child_claims_against"),
        CheckConstraint("status IN ('open', 'applied', 'recovered', 'rejected')", name="ck_child_claims_status"),
        CheckConstraint("recoverable_minor > 0", name="ck_child_claims_recoverable"),
        CheckConstraint("applied_minor >= 0 AND applied_minor <= recoverable_minor", name="ck_child_claims_applied"),
        CheckConstraint("status <> 'recovered' OR bank_reference IS NOT NULL", name="ck_child_claims_recovered"),
        Index("ix_child_claims_claim", "claim_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deal_claims.id", ondelete="RESTRICT", name="fk_child_claims_claim_id"), nullable=False
    )
    against: Mapped[str] = mapped_column(String(8), nullable=False)
    recoverable_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="open")
    #: For a seller claim: how much was taken off its unpaid payments.
    applied_minor: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    note: Mapped[str] = mapped_column(String(500), nullable=False)
    bank_reference: Mapped[str | None] = mapped_column(String(60), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_child_claims_created_by"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
