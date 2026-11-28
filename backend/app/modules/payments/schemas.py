from __future__ import annotations

from datetime import datetime

from app.shared.schemas import CamelModel, RequestModel, text


class MilestoneOut(CamelModel):
    """A payment milestone as its own party reads it."""

    sequence: int
    kind: str
    amount_minor: int
    currency: str
    due_event: str
    due_days: int
    due_at: datetime | None
    status: str


class DeskMilestoneOut(MilestoneOut):
    id: str
    leg: str
    gate: str
    cleared_at: datetime | None


class PayoutRequestIn(RequestModel):
    milestone_id: str


class PayoutNoteIn(RequestModel):
    note: text(300, 3)  # type: ignore[valid-type]


class PayoutPaidIn(RequestModel):
    #: The bank's reference for the transfer made in its portal.
    bank_reference: text(60, 4)  # type: ignore[valid-type]


class PayoutApprovalOut(CamelModel):
    admin_id: str
    note: str
    created_at: datetime


class PayoutOut(CamelModel):
    id: str
    deal_code: str
    milestone_kind: str
    amount_minor: int
    currency: str
    account_masked: str
    status: str
    requested_by: str
    requested_at: datetime
    approved_at: datetime | None
    paid_at: datetime | None
    bank_reference: str | None
    rejected_reason: str | None
    approvals: list[PayoutApprovalOut]


class PayableOut(CamelModel):
    """A seller milestone as finance sees it: what stops it, and its payout."""

    milestone_id: str
    sequence: int
    kind: str
    amount_minor: int
    currency: str
    due_event: str
    status: str
    blockers: list[str]
    payout: PayoutOut | None
