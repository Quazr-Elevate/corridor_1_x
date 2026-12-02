"""The finance console's overview (M5 · S12, CX-123, A-087).

One call that says what is waiting for finance anywhere: payments to
match, payouts to ask for, approve or record, document and escrow releases,
deals ready to settle and why some can't be, and open alerts. Each list
points at the action that clears it, so the queue is worked from the
console alone."""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.banking import BankStatementLine
from app.models.deal import Deal, DealStatus as S
from app.models.escrow import EscrowRelease, FinanceAlert
from app.models.execution import DocumentRelease
from app.models.payment import PaymentMilestone, SellerPayout
from app.modules.execution import acceptance
from app.modules.payments import payouts

#: Deals where a seller payment can fall due.
PAYING = (S.CONTRACTED, S.ADVANCE_PAID, S.IN_PRODUCTION, S.INSPECTED, S.SHIPPED, S.ARRIVED, S.DELIVERED, S.ACCEPTED)
LIST_LIMIT = 50


@dataclass(frozen=True)
class DuePayout:
    deal_code: str
    milestone_id: str
    kind: str
    amount_minor: int
    currency: str


@dataclass(frozen=True)
class ToSettle:
    deal_code: str
    problems: list[str]


@dataclass(frozen=True)
class Overview:
    unmatched_lines: int
    payouts_to_approve: int
    payouts_to_record: int
    document_releases: int
    escrow_releases: int
    open_alerts: int
    payouts_due: list[DuePayout]
    to_settle: list[ToSettle]


async def _count(db: AsyncSession, model, *where) -> int:
    return int(await db.scalar(select(func.count()).select_from(model).where(*where)) or 0)


async def overview(db: AsyncSession) -> Overview:
    due: list[DuePayout] = []
    open_seller = await db.execute(
        select(PaymentMilestone, Deal).join(Deal, Deal.id == PaymentMilestone.deal_id)
        .where(PaymentMilestone.leg == "seller", PaymentMilestone.status == "open", Deal.status.in_(PAYING))
        .order_by(Deal.code, PaymentMilestone.sequence)
    )
    for milestone, deal in open_seller.all():
        if len(due) >= LIST_LIMIT:
            break
        if await payouts.live_payout(db, milestone.id) is not None:
            continue
        found, _ = await payouts.blockers(db, deal, milestone)
        if not found:
            due.append(DuePayout(deal.code, str(milestone.id), milestone.kind, milestone.payable_minor, milestone.currency))
    accepted = list(await db.scalars(select(Deal).where(Deal.status == S.ACCEPTED).order_by(Deal.code).limit(LIST_LIMIT)))
    return Overview(
        unmatched_lines=await _count(db, BankStatementLine, BankStatementLine.status == "unmatched"),
        payouts_to_approve=await _count(db, SellerPayout, SellerPayout.status == "requested"),
        payouts_to_record=await _count(db, SellerPayout, SellerPayout.status == "approved"),
        document_releases=await _count(db, DocumentRelease, DocumentRelease.status == "requested"),
        escrow_releases=await _count(db, EscrowRelease, EscrowRelease.status == "requested"),
        open_alerts=await _count(db, FinanceAlert, FinanceAlert.acknowledged_at.is_(None)),
        payouts_due=due,
        to_settle=[ToSettle(d.code, await acceptance.settlement_problems(db, d)) for d in accepted],
    )
