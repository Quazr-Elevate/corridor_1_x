"""Claim responses: the buyer's (its own leg only) and the desk's."""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import mask
from app.models.banking import BankAccount
from app.models.deal import Deal
from app.models.execution import CLAIM_OPEN, DealClaim
from app.models.payment import ClaimRefund
from app.modules.claims import ladder, refunds
from app.modules.claims.schemas import (
    BuyerClaimOut,
    ChildClaimOut,
    DeskClaimOut,
    EvidenceOut,
    RefundApprovalOut,
    RefundOut,
    RefundSummaryOut,
)


def _evidence(items) -> list[EvidenceOut]:
    return [EvidenceOut(id=str(e.id), kind=e.kind, filename=e.filename, by_buyer=e.uploaded_by_user_id is not None,
                        created_at=e.created_at) for e in items]


async def buyer_claim_out(db: AsyncSession, claim: DealClaim, deal: Deal) -> BuyerClaimOut:
    refund = await refunds.live_refund(db, claim.id)
    open_ = claim.status in CLAIM_OPEN
    return BuyerClaimOut(
        id=str(claim.id), deal_code=deal.code, status=claim.status, reason=claim.reason,
        amount_minor=claim.amount_minor, currency=claim.currency, offer_minor=claim.offer_minor,
        offer_note=claim.offer_note, settled_minor=claim.settled_minor, raised_at=claim.raised_at,
        settled_at=claim.settled_at,
        evidence=_evidence(e for e in await ladder.evidence_of(db, claim.id) if e.uploaded_by_user_id is not None),
        refund=RefundSummaryOut(status=refund.status, amount_minor=refund.amount_minor, currency=refund.currency,
                                paid_at=refund.paid_at) if refund else None,
        can_add_evidence=open_, can_respond=claim.status == "offer",
        can_withdraw=(claim.status, "withdrawn") in ladder.MOVES,
    )


async def refund_out(db: AsyncSession, r: ClaimRefund, deal: Deal) -> RefundOut:
    account = await db.get(BankAccount, r.bank_account_id)
    return RefundOut(
        id=str(r.id), claim_id=str(r.claim_id), deal_code=deal.code, amount_minor=r.amount_minor, currency=r.currency,
        account_masked=mask(account.account_last4), status=r.status, requested_by=str(r.requested_by),
        requested_at=r.requested_at, approved_at=r.approved_at, paid_at=r.paid_at, bank_reference=r.bank_reference,
        rejected_reason=r.rejected_reason,
        approvals=[RefundApprovalOut(admin_id=str(a.admin_id), note=a.note, created_at=a.created_at)
                   for a in await refunds.approvals_of(db, r.id)],
    )


async def desk_claim_out(db: AsyncSession, claim: DealClaim, deal: Deal) -> DeskClaimOut:
    refund = await refunds.live_refund(db, claim.id)
    return DeskClaimOut(
        id=str(claim.id), deal_code=deal.code, status=claim.status, reason=claim.reason,
        amount_minor=claim.amount_minor, currency=claim.currency, offer_minor=claim.offer_minor,
        offer_note=claim.offer_note, settled_minor=claim.settled_minor, settlement_note=claim.settlement_note,
        raised_at=claim.raised_at, settled_at=claim.settled_at,
        recoverable_minor=await ladder.recoverable(db, claim),
        shortfall_limit_minor=claim.shortfall_limit_minor, shortfall_reason=claim.shortfall_reason,
        children=[ChildClaimOut(id=str(c.id), against=c.against, recoverable_minor=c.recoverable_minor,
                                applied_minor=c.applied_minor, currency=c.currency, status=c.status, note=c.note,
                                bank_reference=c.bank_reference, created_at=c.created_at)
                  for c in await ladder.children_of(db, claim.id)],
        evidence=_evidence(await ladder.evidence_of(db, claim.id)),
        refund=await refund_out(db, refund, deal) if refund else None,
        next_steps=[to for (frm, to), who in ladder.MOVES.items() if frm == claim.status and who == "desk"],
    )
