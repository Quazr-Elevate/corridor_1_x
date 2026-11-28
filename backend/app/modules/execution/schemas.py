from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import Field

from app.shared.schemas import CamelModel, RequestModel, text

Currency = Literal["INR", "AED", "USD"]


class ProductionUpdateIn(RequestModel):
    ready_date: date
    note: text(1000, 3)  # type: ignore[valid-type]


class ForceMajeureNoticeIn(RequestModel):
    reason: text(1000, 10)  # type: ignore[valid-type]


class NoteIn(RequestModel):
    note: text(300, 3)  # type: ignore[valid-type]


class ProductionUpdateOut(CamelModel):
    ready_date: date
    note: str
    held: bool
    created_at: datetime


class ShipmentRiskOut(CamelModel):
    ready_date: date
    latest_shipment: date
    flagged_at: datetime
    notice_due_at: datetime
    notice_filed_at: datetime | None
    notice_reason: str | None
    notice_missed_at: datetime | None


class ProductionOut(CamelModel):
    """The seller's own view, and the desk's: updates newest first and any open risk."""

    deal_code: str
    deal_status: str
    latest_shipment: date
    updates: list[ProductionUpdateOut]
    risk: ShipmentRiskOut | None


class InspectionBookIn(RequestModel):
    scheduled_for: date
    #: For a re-inspection only: what the seller pays (recorded, not charged here).
    reinspection_fee_minor: int | None = Field(default=None, gt=0, lt=10**12)
    reinspection_fee_currency: Currency | None = None


class InspectionConfirmIn(RequestModel):
    container_nos: list[text(20, 4)] = Field(min_length=1, max_length=50)  # type: ignore[valid-type]
    seal_nos: list[text(40, 2)] = Field(min_length=1, max_length=50)  # type: ignore[valid-type]
    retained_seal_no: text(40, 2)  # type: ignore[valid-type]


class DealCancellationIn(RequestModel):
    reason: text(200, 5)  # type: ignore[valid-type]


class InspectionResultOut(CamelModel):
    parameter_id: str
    name: str
    value: str
    limit: str
    operator: str
    meets: bool


class InspectionOut(CamelModel):
    id: str
    attempt: int
    agency: str
    inspection_point: str
    scheduled_for: date
    ready_date: date
    status: str
    reinspection_fee_minor: int | None
    reinspection_fee_currency: str | None
    certificate_filename: str | None
    results: list[InspectionResultOut] | None
    container_nos: list[str] | None
    seal_nos: list[str] | None
    retained_seal_no: str | None
    booked_at: datetime
    resulted_at: datetime | None
    confirmed_at: datetime | None


class LimitOut(CamelModel):
    parameter_id: str
    name: str
    value: str
    operator: str


class InspectionsOut(CamelModel):
    """A deal's inspections, the limits they're checked against, and whether
    the desk may now cancel."""

    deal_code: str
    deal_status: str
    limits: list[LimitOut]
    inspections: list[InspectionOut]
    can_cancel: bool


class ShipmentIn(RequestModel):
    carrier: text(100, 2)  # type: ignore[valid-type]
    booking_ref: text(60, 2)  # type: ignore[valid-type]
    vessel: text(100, 2)  # type: ignore[valid-type]
    voyage: text(40, 1)  # type: ignore[valid-type]
    port_of_loading: text(100, 2)  # type: ignore[valid-type]
    port_of_discharge: text(100, 2)  # type: ignore[valid-type]
    etd: date
    eta: date


class CheckOut(CamelModel):
    rule: str
    passed: bool
    message: str


class ShippingDocumentOut(CamelModel):
    """As the desk and logistics see it, with the validator's checks."""

    id: str
    kind: str
    leg: str
    source: str
    number: str
    filename: str | None
    content_sha256: str
    fields: dict | None
    checks: list[CheckOut] | None
    passed: bool
    created_at: datetime


class ShipmentOut(CamelModel):
    deal_code: str
    deal_status: str
    booked_in_name_of: str | None
    carrier: str | None
    booking_ref: str | None
    vessel: str | None
    voyage: str | None
    port_of_loading: str | None
    port_of_discharge: str | None
    etd: date | None
    eta: date | None
    shipped_at: datetime | None
    documents: list[ShippingDocumentOut]


class PartyDocumentOut(CamelModel):
    """A party's own document: no fields, checks or other leg."""

    id: str
    kind: str
    number: str
    created_at: datetime


class TimelineStepOut(CamelModel):
    status: str
    label: str
    state: str
    reached_at: datetime | None


class TimelineOut(CamelModel):
    """One party's view: its own next step, vessel and ETA, its own B/L only."""

    deal_code: str
    status: str
    steps: list[TimelineStepOut]
    next_step: str
    vessel: str | None
    eta: date | None
    bl_number: str | None


class DeskTimelineOut(CamelModel):
    deal_code: str
    status: str
    steps: list[TimelineStepOut]
    next_step: str
    vessel: str | None
    eta: date | None
    bl_numbers: dict[str, str]


class PackLegOut(CamelModel):
    leg: str
    complete: bool
    missing: list[str]
    failing: list[str]


class BankPackOut(CamelModel):
    deal_code: str
    legs: list[PackLegOut]


class PackDownloadIn(RequestModel):
    reason: text(300, 5)  # type: ignore[valid-type]


class DocumentReleaseApprovalOut(CamelModel):
    side: str
    admin_id: str
    note: str
    created_at: datetime


class DocumentReleaseOut(CamelModel):
    id: str
    deal_code: str
    deal_status: str
    status: str
    requested_by: str | None
    requested_at: datetime
    sent_at: datetime | None
    rejected_reason: str | None
    approvals: list[DocumentReleaseApprovalOut]


class DocumentReleaseStateOut(CamelModel):
    """Whether the buyer's documents can go, what still blocks them, and the live request."""

    deal_code: str
    deal_status: str
    unpaid: list[str]
    release: DocumentReleaseOut | None


class ReleaseDecisionIn(RequestModel):
    decision: Literal["approve", "reject"]
    note: text(300, 3)  # type: ignore[valid-type]


class ArrivalIn(RequestModel):
    #: When the goods were discharged; now when left out.
    arrived_at: datetime | None = None


class ClaimIn(RequestModel):
    reason: text(2000, 10)  # type: ignore[valid-type]


class AcceptanceOut(CamelModel):
    """The buyer's view: whether it can accept or claim, and until when."""

    deal_code: str
    status: str
    arrived_at: datetime | None
    claim_window_ends_at: datetime | None
    can_accept: bool
    can_claim: bool
    claim_open: bool


class ClaimOut(CamelModel):
    id: str
    reason: str
    status: str
    raised_at: datetime
    settled_at: datetime | None
    settlement_note: str | None


class DeskAcceptanceOut(CamelModel):
    deal_code: str
    status: str
    arrived_at: datetime | None
    delivered_at: datetime | None
    claim_window_ends_at: datetime | None
    claims: list[ClaimOut]
    settlement_problems: list[str]


class SettlementOut(CamelModel):
    deal_code: str
    status: str
    settled: bool
    problems: list[str]
