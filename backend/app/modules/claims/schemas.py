from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.shared.schemas import CamelModel, RequestModel, text

Currency = Literal["INR", "AED", "USD"]
#: A claim is bounded by the contract's value anyway; this stops nonsense early.
Minor = Field(gt=0, le=10**15)


class ClaimIn(RequestModel):
    reason: text(2000, 10)  # type: ignore[valid-type]
    amount_minor: int = Minor


class ClaimNoteIn(RequestModel):
    note: text(500, 3)  # type: ignore[valid-type]


class AmountNoteIn(RequestModel):
    amount_minor: int = Field(ge=0, le=10**15)
    note: text(500, 3)  # type: ignore[valid-type]


class ChildClaimIn(RequestModel):
    against: Literal["seller", "insurer"]
    recoverable_minor: int = Minor
    currency: Currency
    note: text(500, 3)  # type: ignore[valid-type]


class ShortfallIn(RequestModel):
    limit_minor: int = Field(ge=0, le=10**15)
    reason: text(500, 10)  # type: ignore[valid-type]


class BankReferenceIn(RequestModel):
    bank_reference: text(60, 4)  # type: ignore[valid-type]


class EvidenceOut(CamelModel):
    id: str
    kind: str
    filename: str
    by_buyer: bool
    created_at: datetime


class RefundSummaryOut(CamelModel):
    status: str
    amount_minor: int
    currency: str
    paid_at: datetime | None


class BuyerClaimOut(CamelModel):
    """The buyer's own claim. Child claims, the shortfall and anything the
    desk uploaded stay off this view: they are about the other leg."""

    id: str
    deal_code: str
    status: str
    reason: str
    amount_minor: int | None
    currency: str | None
    offer_minor: int | None
    offer_note: str | None
    settled_minor: int | None
    raised_at: datetime
    settled_at: datetime | None
    evidence: list[EvidenceOut]
    refund: RefundSummaryOut | None
    can_add_evidence: bool
    can_respond: bool
    can_withdraw: bool


class ChildClaimOut(CamelModel):
    id: str
    against: str
    recoverable_minor: int
    applied_minor: int
    currency: str
    status: str
    note: str
    bank_reference: str | None
    created_at: datetime


class RefundApprovalOut(CamelModel):
    admin_id: str
    note: str
    created_at: datetime


class RefundOut(CamelModel):
    id: str
    claim_id: str
    deal_code: str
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
    approvals: list[RefundApprovalOut]


class DeskClaimOut(CamelModel):
    id: str
    deal_code: str
    status: str
    reason: str
    amount_minor: int | None
    currency: str | None
    offer_minor: int | None
    offer_note: str | None
    settled_minor: int | None
    settlement_note: str | None
    raised_at: datetime
    settled_at: datetime | None
    recoverable_minor: int
    shortfall_limit_minor: int | None
    shortfall_reason: str | None
    children: list[ChildClaimOut]
    evidence: list[EvidenceOut]
    refund: RefundOut | None
    #: The rungs the desk can move this claim to now.
    next_steps: list[str]
