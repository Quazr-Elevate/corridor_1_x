"""Refunding a settled claim to the buyer (M6 · S13, CX-124, A-088).

Settling a claim leaves Corridor One X owing the buyer the settled amount
(``buyer_receivable`` in credit). Finance asks for the refund (the maker),
to the buyer's verified account in the claim's currency, past its
cooling-off; two others holding ``payouts.approve`` approve, never the
maker; finance records the bank's reference once it's sent, which posts the
ledger. The same rules as a seller payout, so the same shape."""
from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.time import ensure_aware, utcnow
from app.models.banking import BankAccount
from app.models.deal import Deal
from app.models.execution import DealClaim
from app.models.payment import ClaimRefund, RefundApproval
from app.modules.ledger import service as ledger
from app.modules.ledger.service import Line

APPROVALS_NEEDED = 2


async def _buyer_account(db: AsyncSession, deal: Deal, currency: str) -> BankAccount | None:
    return await db.scalar(select(BankAccount).where(
        BankAccount.business_id == deal.buyer_business_id, BankAccount.currency == currency,
        BankAccount.status == "verified",
    ))


async def blockers(db: AsyncSession, deal: Deal, claim: DealClaim,
                   fixed_account_id: uuid.UUID | None = None) -> tuple[list[str], BankAccount | None]:
    out = []
    if claim.status != "settled" or not claim.settled_minor:
        out.append("Only a claim settled for an amount is refunded.")
    account = await _buyer_account(db, deal, claim.currency)
    if account is None:
        out.append(f"The buyer has no verified {claim.currency} bank account.")
    elif fixed_account_id and account.id != fixed_account_id:
        out.append("The buyer's bank account changed after the refund was asked for. Ask again.")
    elif account.cooling_off_until and ensure_aware(account.cooling_off_until) > utcnow():
        out.append(f"The buyer's account is in its cooling-off period until {account.cooling_off_until:%d %b %Y %H:%M} UTC.")
    return out, account


async def live_refund(db: AsyncSession, claim_id: uuid.UUID) -> ClaimRefund | None:
    return await db.scalar(select(ClaimRefund).where(ClaimRefund.claim_id == claim_id, ClaimRefund.status != "rejected"))


async def request(db: AsyncSession, admin_id: uuid.UUID, claim: DealClaim) -> tuple[ClaimRefund, Deal]:
    if await live_refund(db, claim.id) is not None:
        raise Conflict("A refund for this claim has already been asked for.")
    deal = await db.get(Deal, claim.deal_id)
    found, account = await blockers(db, deal, claim)
    if found:
        raise Conflict(" ".join(found))
    refund = ClaimRefund(id=uuid.uuid4(), claim_id=claim.id, deal_id=deal.id, amount_minor=claim.settled_minor,
                         currency=claim.currency, bank_account_id=account.id, status="requested",
                         requested_by=admin_id, requested_at=utcnow())
    db.add(refund)
    await db.flush()
    return refund, deal


async def _get(db: AsyncSession, refund_id: uuid.UUID | None) -> tuple[ClaimRefund, Deal]:
    refund = await db.get(ClaimRefund, refund_id, with_for_update=True) if refund_id else None
    if refund is None:
        raise NotFound("Refund not found.")
    return refund, await db.get(Deal, refund.deal_id)


async def approvals_of(db: AsyncSession, refund_id: uuid.UUID) -> list[RefundApproval]:
    return list(await db.scalars(select(RefundApproval).where(RefundApproval.refund_id == refund_id)
                                 .order_by(RefundApproval.created_at)))


async def approve(db: AsyncSession, admin_id: uuid.UUID, refund_id: uuid.UUID | None, note: str) -> tuple[ClaimRefund, Deal]:
    refund, deal = await _get(db, refund_id)
    if refund.status != "requested":
        raise Conflict("This refund isn't waiting for approval.")
    if refund.requested_by == admin_id:
        raise Forbidden("You asked for this refund, so two other people must approve it.")
    approvals = await approvals_of(db, refund.id)
    if any(a.admin_id == admin_id for a in approvals):
        raise Conflict("You've already approved this refund. A second person must approve it.")
    if len(approvals) + 1 >= APPROVALS_NEEDED:
        claim = await db.get(DealClaim, refund.claim_id)
        found, _ = await blockers(db, deal, claim, fixed_account_id=refund.bank_account_id)
        if found:
            raise Conflict(" ".join(found))
        refund.status, refund.approved_at = "approved", utcnow()
    db.add(RefundApproval(id=uuid.uuid4(), refund_id=refund.id, admin_id=admin_id, note=note))
    await db.flush()
    return refund, deal


async def reject(db: AsyncSession, refund_id: uuid.UUID | None, reason: str) -> tuple[ClaimRefund, Deal]:
    refund, deal = await _get(db, refund_id)
    if refund.status not in ("requested", "approved"):
        raise Conflict("Only a refund not yet paid can be refused.")
    refund.status, refund.rejected_reason = "rejected", reason
    return refund, deal


async def record_paid(db: AsyncSession, admin_id: uuid.UUID, refund_id: uuid.UUID | None,
                      bank_reference: str) -> tuple[ClaimRefund, Deal]:
    refund, deal = await _get(db, refund_id)
    if refund.status != "approved":
        raise Conflict("Only an approved refund can be recorded as paid.")
    account = await db.get(BankAccount, refund.bank_account_id)
    if account is None or account.status != "verified":
        raise Conflict("The buyer's bank account changed after approval. Refuse this refund and ask again.")
    refund.status, refund.paid_at, refund.paid_by, refund.bank_reference = "paid", utcnow(), admin_id, bank_reference
    await ledger.post(
        db, kind="claim_refund", memo=f"{deal.code}: claim refunded to the buyer ({bank_reference})",
        deal_id=deal.id, idempotency_key=f"refund:{refund.id}", reference=("claim_refund", str(refund.id)),
        admin_id=admin_id, lines=[Line("buyer_receivable", refund.amount_minor, refund.currency, "buyer"),
                                  Line("bank", -refund.amount_minor, refund.currency)],
    )
    return refund, deal


async def queue(db: AsyncSession) -> list[tuple[ClaimRefund, Deal]]:
    """Refunds not yet paid, oldest first: what finance has to act on."""
    rows = await db.execute(select(ClaimRefund, Deal).join(Deal, Deal.id == ClaimRefund.deal_id)
                            .where(ClaimRefund.status.in_(("requested", "approved"))).order_by(ClaimRefund.requested_at))
    return [(r, d) for r, d in rows.all()]
