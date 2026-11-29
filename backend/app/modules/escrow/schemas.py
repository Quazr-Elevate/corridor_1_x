from __future__ import annotations

from datetime import datetime
from typing import Literal

from app.shared.schemas import CamelModel, RequestModel, text


class ReleaseRequestIn(RequestModel):
    stage: Literal[1, 2]


class ReleaseDecisionIn(RequestModel):
    decision: Literal["approve", "reject"]
    #: What was checked (the B/L, the acceptance), or why it is refused.
    note: text(300, 3)  # type: ignore[valid-type]


class ApprovalOut(CamelModel):
    side: str
    admin_id: str
    note: str
    created_at: datetime


class ReleaseOut(CamelModel):
    id: str
    deal_code: str
    deal_status: str
    stage: int
    amount_minor: int
    currency: str
    status: str
    requested_by: str | None
    requested_at: datetime
    released_at: datetime | None
    rejected_reason: str | None
    approvals: list[ApprovalOut]


class EscrowOut(CamelModel):
    """A deal's escrow: the deposit, its two stages, and every request."""

    deal_code: str
    deposit_minor: int
    currency: str
    deposit_status: str
    stage_amounts: list[int]
    releases: list[ReleaseOut]


class ClockOut(CamelModel):
    deal_code: str
    kind: str
    started_at: datetime
    deadline_at: datetime
    completed_at: datetime | None
    warned_at: datetime | None
    defaulted_at: datetime | None


class AlertOut(CamelModel):
    id: str
    kind: str
    deal_code: str | None
    message: str
    created_at: datetime


class ClocksOverviewOut(CamelModel):
    """The running clocks, nearest deadline first, and the default count."""

    defaults_last_12_months: int
    clocks: list[ClockOut]
