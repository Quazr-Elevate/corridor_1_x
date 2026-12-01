"""From arrival to close (M5 · S12, CX-122, A-087).

Logistics records arrival (discharge) and delivery. The sales contract's
claim window runs from arrival. Only the buyer's own signed-in user accepts
the goods or raises a claim (the claims ladder is :mod:`app.modules.claims.ladder`).
A window that ends with no claim accepts the delivered goods.

Settlement fails closed: the deal moves to SETTLED only when every payment
is cleared or paid and the buyer receivable, buyer escrow, seller payable
and claim reserve net to zero in every currency. Otherwise it stays ACCEPTED and finance gets a
``settlement_blocked`` alert naming what doesn't net."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequest, Conflict, NotFound
from app.core.time import utcnow
from app.models.contract import DealDocument
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.escrow import FinanceAlert
from app.models.execution import Shipment
from app.models.ledger import LedgerEntry
from app.models.payment import PaymentMilestone
from app.models.user import User
from app.modules.deals.machine import Actor, transition
from app.modules.negotiation import service as chat

#: Accounts that must be empty for a deal to be settled.
MUST_NET = ("buyer_receivable", "buyer_escrow", "seller_payable", "claim_reserve")


@dataclass(frozen=True)
class Settlement:
    settled: bool
    problems: list[str]


async def _shipment(db: AsyncSession, deal: Deal) -> Shipment:
    shipment = await db.scalar(select(Shipment).where(Shipment.deal_id == deal.id))
    if shipment is None:
        raise Conflict("This deal has no shipment.")
    return shipment


async def _claim_days(db: AsyncSession, deal_id: uuid.UUID) -> int:
    sales = await db.scalar(select(DealDocument).where(
        DealDocument.deal_id == deal_id, DealDocument.kind == "contract", DealDocument.side == "buyer",
        DealDocument.status == "effective"))
    if sales is None:
        raise Conflict("This deal has no sales contract in effect.")
    return int(sales.terms["claim_window_days"])


async def record_arrival(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, at: datetime | None = None) -> Shipment:
    if deal.status != S.SHIPPED:
        raise Conflict("Arrival is recorded for a shipped deal.")
    shipment = await _shipment(db, deal)
    at = at or utcnow()
    if at > utcnow():
        raise BadRequest("The arrival can't be in the future.")
    shipment.arrived_at = at
    shipment.claim_window_ends_at = at + timedelta(days=await _claim_days(db, deal.id))
    transition(db, deal, S.ARRIVED, actor=Actor.admin(admin_id), details={"claim_window_ends_at": shipment.claim_window_ends_at.isoformat()})
    return shipment


async def record_delivery(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> Shipment:
    if deal.status != S.ARRIVED:
        raise Conflict("Delivery is recorded once the goods have arrived.")
    shipment = await _shipment(db, deal)
    shipment.delivered_at = utcnow()
    transition(db, deal, S.DELIVERED, actor=Actor.admin(admin_id))
    return shipment


async def _buyer_deal(db: AsyncSession, user: User, code: str) -> Deal:
    p = await chat.party(db, user, code)
    if p.side != "buyer":
        raise NotFound("Deal not found.")
    return p.deal


async def accept(db: AsyncSession, user: User, code: str) -> Deal:
    """The buyer's own signed-in user accepts the delivered goods."""
    deal = await _buyer_deal(db, user, code)
    if deal.status != S.DELIVERED:
        raise Conflict("Goods can be accepted once they are delivered.")
    transition(db, deal, S.ACCEPTED, actor=Actor.user(user.id))
    return deal


async def accept_expired(db: AsyncSession, now: datetime | None = None) -> int:
    """Hourly: delivered goods whose claim window has ended without a claim are accepted."""
    now = now or utcnow()
    rows = await db.execute(select(Deal, Shipment).join(Shipment, Shipment.deal_id == Deal.id).where(
        Deal.status == S.DELIVERED, Shipment.claim_window_ends_at.is_not(None), Shipment.claim_window_ends_at <= now))
    n = 0
    for deal, _ in rows.all():
        transition(db, deal, S.ACCEPTED, actor=Actor.system(), details={"by": "claim_window_expired"})
        n += 1
    return n


async def settlement_problems(db: AsyncSession, deal: Deal) -> list[str]:
    problems = []
    open_ms = list(await db.scalars(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.status == "open")))
    for m in open_ms:
        problems.append(f"The {m.leg}'s {m.kind.replace('_', ' ')} ({m.currency} {m.payable_minor / 100:,.2f}) is still open.")
    rows = await db.execute(
        select(LedgerEntry.account, LedgerEntry.currency, func.sum(LedgerEntry.amount_minor))
        .where(LedgerEntry.deal_id == deal.id, LedgerEntry.account.in_(MUST_NET))
        .group_by(LedgerEntry.account, LedgerEntry.currency))
    for account, currency, amount in rows:
        if int(amount):
            problems.append(f"{account.replace('_', ' ')} doesn't net to zero: {currency} {int(amount) / 100:,.2f}.")
    return problems


async def settle(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> Settlement:
    """ACCEPTED → SETTLED when the books net; otherwise a finance alert, and the deal stays put."""
    if deal.status != S.ACCEPTED:
        raise Conflict("Only an accepted deal can be settled.")
    problems = await settlement_problems(db, deal)
    if problems:
        db.add(FinanceAlert(id=uuid.uuid4(), kind="settlement_blocked", deal_id=deal.id,
                            message=f"{deal.code} can't be settled: " + " ".join(problems)[:250]))
        return Settlement(False, problems)
    transition(db, deal, S.SETTLED, actor=Actor.admin(admin_id))
    return Settlement(True, [])


def close(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> None:
    if deal.status != S.SETTLED:
        raise Conflict("Only a settled deal can be closed.")
    transition(db, deal, S.CLOSED, actor=Actor.admin(admin_id))
