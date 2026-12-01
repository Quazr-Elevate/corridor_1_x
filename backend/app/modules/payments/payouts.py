"""Seller payouts (M5 · S12, CX-121, A-087).

Corridor One X pays the seller only from money the buyer has already paid:
a payout due at an event needs every buyer milestone due at or before that
event cleared. Payouts due on shipment, documents or acceptance also need
the seller's document pack complete; the retention waits for acceptance; an
open claim holds every unpaid payout. The money goes to the seller's
verified account in that currency, past its cooling-off, and the one fixed
at the request: a replaced account stops it.

Finance asks (the maker); two others holding ``payouts.approve`` approve;
the checks run again at the second approval. Finance then records the
bank's reference once the transfer is made in the bank portal, which posts
the ledger and marks the milestone paid."""
from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.time import ensure_aware, utcnow
from app.models.banking import BankAccount
from app.models.deal import Deal, DealStatus as S
from app.models.payment import PaymentMilestone, PayoutApproval, SellerPayout
from app.modules.escrow import clocks
from app.modules.execution import pack
from app.modules.ledger import service as ledger
from app.modules.ledger.service import Line

EVENT_ORDER = {"contract_effective": 0, "shipment": 1, "documents": 2, "acceptance": 3}
NEEDS_PACK = ("shipment", "documents", "acceptance")
ACCEPTED = frozenset({S.ACCEPTED, S.SETTLED})
APPROVALS_NEEDED = 2


@dataclass(frozen=True)
class Payable:
    milestone: PaymentMilestone
    blockers: list[str]
    account: BankAccount | None
    payout: SellerPayout | None


async def _verified_account(db: AsyncSession, deal: Deal, currency: str) -> BankAccount | None:
    return await db.scalar(select(BankAccount).where(
        BankAccount.business_id == deal.seller_business_id, BankAccount.currency == currency,
        BankAccount.status == "verified",
    ))


async def blockers(db: AsyncSession, deal: Deal, milestone: PaymentMilestone,
                   fixed_account_id: uuid.UUID | None = None) -> tuple[list[str], BankAccount | None]:
    """Everything that stops this milestone being paid now, in words finance can act on."""
    out = []
    if deal.status == S.DISPUTED:
        out.append("The buyer has an open claim; every unpaid payout waits for it.")
    if deal.status == S.CANCELLED:
        out.append("The deal is cancelled.")
    due = EVENT_ORDER[milestone.due_event]
    buyer = await db.scalars(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.leg == "buyer"))
    unpaid = [m for m in buyer if EVENT_ORDER[m.due_event] <= due and m.status != "cleared"]
    if unpaid:
        out.append("The buyer hasn't paid up to this point: " +
                   ", ".join(sorted({m.kind.replace("_", " ") for m in unpaid})) + " still open.")
    if milestone.kind == "retention" and deal.status not in ACCEPTED:
        out.append("The retention is paid once the buyer has accepted the goods.")
    if milestone.due_event in NEEDS_PACK:
        s = await pack.status(db, deal, "seller")
        if not s.complete:
            out.append("The seller's document pack isn't complete: " + ", ".join(s.missing + s.failing) + ".")
    account = await _verified_account(db, deal, milestone.currency)
    if account is None:
        out.append(f"The seller has no verified {milestone.currency} bank account.")
    elif fixed_account_id and account.id != fixed_account_id:
        out.append("The seller's bank account changed after the payout was asked for. Ask again.")
    elif account.cooling_off_until and ensure_aware(account.cooling_off_until) > utcnow():
        out.append(f"The seller's account is in its cooling-off period until {account.cooling_off_until:%d %b %Y %H:%M} UTC.")
    return out, account


async def live_payout(db: AsyncSession, milestone_id: uuid.UUID) -> SellerPayout | None:
    return await db.scalar(select(SellerPayout).where(
        SellerPayout.milestone_id == milestone_id, SellerPayout.status != "rejected"))


async def payables(db: AsyncSession, deal: Deal) -> list[Payable]:
    """Each seller milestone, what stops it, and its live payout."""
    rows = list(await db.scalars(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.leg == "seller").order_by(PaymentMilestone.sequence)))
    out = []
    for m in rows:
        payout = await live_payout(db, m.id)
        found, account = ([], None) if m.status != "open" else await blockers(db, deal, m)
        out.append(Payable(m, found, account, payout))
    return out


async def request(db: AsyncSession, admin_id: uuid.UUID, milestone_id: uuid.UUID | None) -> tuple[SellerPayout, Deal]:
    milestone = await db.get(PaymentMilestone, milestone_id) if milestone_id else None
    if milestone is None or milestone.leg != "seller":
        raise NotFound("Seller payment not found.")
    if milestone.status != "open":
        raise Conflict("This payment has already been made.")
    if await live_payout(db, milestone.id) is not None:
        raise Conflict("A payout for this payment has already been asked for.")
    deal = await db.get(Deal, milestone.deal_id)
    found, account = await blockers(db, deal, milestone)
    if found:
        raise Conflict(" ".join(found))
    payout = SellerPayout(id=uuid.uuid4(), deal_id=deal.id, milestone_id=milestone.id, amount_minor=milestone.payable_minor,
                          currency=milestone.currency, bank_account_id=account.id, status="requested",
                          requested_by=admin_id, requested_at=utcnow())
    db.add(payout)
    await db.flush()
    return payout, deal


async def _get(db: AsyncSession, payout_id: uuid.UUID | None) -> tuple[SellerPayout, Deal]:
    payout = await db.get(SellerPayout, payout_id, with_for_update=True) if payout_id else None
    if payout is None:
        raise NotFound("Payout not found.")
    return payout, await db.get(Deal, payout.deal_id)


async def approvals_of(db: AsyncSession, payout_id: uuid.UUID) -> list[PayoutApproval]:
    return list(await db.scalars(select(PayoutApproval).where(PayoutApproval.payout_id == payout_id)
                                 .order_by(PayoutApproval.created_at)))


async def approve(db: AsyncSession, admin_id: uuid.UUID, payout_id: uuid.UUID | None, note: str) -> tuple[SellerPayout, Deal]:
    payout, deal = await _get(db, payout_id)
    if payout.status != "requested":
        raise Conflict("This payout isn't waiting for approval.")
    if payout.requested_by == admin_id:
        raise Forbidden("You asked for this payout, so two other people must approve it.")
    approvals = await approvals_of(db, payout.id)
    if any(a.admin_id == admin_id for a in approvals):
        raise Conflict("You've already approved this payout. A second person must approve it.")
    if len(approvals) + 1 >= APPROVALS_NEEDED:
        milestone = await db.get(PaymentMilestone, payout.milestone_id)
        found, _ = await blockers(db, deal, milestone, fixed_account_id=payout.bank_account_id)
        if found:
            raise Conflict(" ".join(found))
        payout.status, payout.approved_at = "approved", utcnow()
    db.add(PayoutApproval(id=uuid.uuid4(), payout_id=payout.id, admin_id=admin_id, note=note))
    await db.flush()
    return payout, deal


async def reject(db: AsyncSession, admin_id: uuid.UUID, payout_id: uuid.UUID | None, reason: str) -> tuple[SellerPayout, Deal]:
    payout, deal = await _get(db, payout_id)
    if payout.status not in ("requested", "approved"):
        raise Conflict("Only a payout not yet paid can be refused.")
    payout.status, payout.rejected_reason = "rejected", reason
    return payout, deal


async def record_paid(db: AsyncSession, admin_id: uuid.UUID, payout_id: uuid.UUID | None,
                      bank_reference: str) -> tuple[SellerPayout, Deal]:
    """The transfer was made in the bank portal: post it and close the milestone."""
    payout, deal = await _get(db, payout_id)
    if payout.status != "approved":
        raise Conflict("Only an approved payout can be recorded as paid.")
    account = await db.get(BankAccount, payout.bank_account_id)
    if account is None or account.status != "verified":
        raise Conflict("The seller's bank account changed after approval. Refuse this payout and ask again.")
    now = utcnow()
    payout.status, payout.paid_at, payout.paid_by, payout.bank_reference = "paid", now, admin_id, bank_reference
    milestone = await db.get(PaymentMilestone, payout.milestone_id)
    milestone.status, milestone.cleared_at = "paid", now
    await ledger.post(
        db, kind="seller_payout", memo=f"{deal.code}: {milestone.kind} paid to the seller ({bank_reference})",
        deal_id=deal.id, idempotency_key=f"payout:{payout.id}", reference=("seller_payout", str(payout.id)),
        admin_id=admin_id, lines=[
            Line("seller_payable", payout.amount_minor, payout.currency, "seller"),
            Line("bank", -payout.amount_minor, payout.currency),
        ],
    )
    # The first money out starts the outlay clock; later payouts leave it (A-084).
    await clocks.start_outlay(db, deal, now)
    return payout, deal
