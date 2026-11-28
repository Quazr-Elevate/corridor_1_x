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
