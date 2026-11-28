from __future__ import annotations

from datetime import date, datetime

from app.shared.schemas import CamelModel, RequestModel, text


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
