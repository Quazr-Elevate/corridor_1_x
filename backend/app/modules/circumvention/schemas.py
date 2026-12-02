from __future__ import annotations

from datetime import datetime
from typing import Literal

from app.shared.schemas import CamelModel, RequestModel, text


class ApproachReportIn(RequestModel):
    description: text(2000, 20)  # type: ignore[valid-type]


class DecisionIn(RequestModel):
    note: text(300, 10)  # type: ignore[valid-type]


class WatchResolveIn(RequestModel):
    outcome: Literal["contacted", "dismissed"]
    note: text(300, 10)  # type: ignore[valid-type]


class OwnReportOut(CamelModel):
    """The reporter's view: its own words and the outcome, nothing about the other company."""

    id: str
    deal_code: str
    status: str
    description: str
    credited: int | None
    created_at: datetime
    decided_at: datetime | None


class DeskReportOut(CamelModel):
    id: str
    deal_code: str
    reporter_code: str | None
    reported_code: str | None
    reported_flagged: bool
    description: str
    status: str
    decision_note: str | None
    credited: int | None
    created_at: datetime
    decided_at: datetime | None


class PairWatchOut(CamelModel):
    id: str
    buyer_code: str | None
    seller_code: str | None
    deals_closed: int
    last_closed_at: datetime
    quiet_days: int
    flagged_at: datetime


class FlagOut(CamelModel):
    company_code: str
    flagged_at: datetime | None
    note: str | None


class LiftIn(RequestModel):
    reason: text(300, 10)  # type: ignore[valid-type]


