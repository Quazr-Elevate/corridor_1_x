"""From contract to production (M5 · S11, CX-115, A-086).

The deal moves to ADVANCE_PAID by itself once the buyer has paid what the
seller needs to start (every buyer milestone gated ``start_production``),
and to IN_PRODUCTION when logistics says so. While the goods are being
made, the seller posts ready dates; a date after the purchase contract's
latest shipment date flags the shipment at risk and gives the seller
``force_majeure_notice_days`` to give notice. The hourly job records a
notice that never came."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequest, Conflict, NotFound
from app.core.time import utcnow
from app.models.contract import DealDocument
from app.models.deal import Deal, DealEvent
from app.models.deal import DealStatus as S
from app.models.execution import ProductionUpdate, ShipmentRisk
from app.models.payment import PaymentMilestone
from app.models.user import User
from app.modules.deals.machine import Actor, transition
from app.modules.masking import service as masking
from app.modules.negotiation import service as chat
from app.modules.rfq import seed
from app.modules.rfq import service as settings_source
from app.ratelimit import RateLimitRule, get_limiter
from app.shared import leakfilter

#: Production updates, per seller user: enough for a busy week, not a flood.
UPDATE_LIMIT = RateLimitRule("deal.production_update:user", limit=20, window_sec=60 * 60)
#: Where the seller can still say when the goods will be ready.
PRODUCING = frozenset({S.CONTRACTED, S.ADVANCE_PAID, S.IN_PRODUCTION})


@dataclass(frozen=True)
class Posted:
    update: ProductionUpdate
    risk: ShipmentRisk | None
    held: bool


async def advance_if_ready(db: AsyncSession, deal: Deal) -> bool:
    """CONTRACTED → ADVANCE_PAID once nothing gated ``start_production`` is
    open on the buyer's side. Called when a buyer milestone clears and when
    the contracts take effect (terms with no such milestone move at once)."""
    if deal.status != S.CONTRACTED:
        return False
    waiting = await db.scalar(select(PaymentMilestone.id).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.leg == "buyer",
        PaymentMilestone.gate == "start_production", PaymentMilestone.status == "open",
    ))
    if waiting is not None:
        return False
    transition(db, deal, S.ADVANCE_PAID, actor=Actor.system())
    return True


def start_production(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, note: str) -> None:
    """Logistics confirms the seller has started (ADVANCE_PAID → IN_PRODUCTION)."""
    if deal.status != S.ADVANCE_PAID:
        raise Conflict("Production can start only once the buyer's advance is in.")
    transition(db, deal, S.IN_PRODUCTION, actor=Actor.admin(admin_id), details={"note": note})


async def latest_shipment(db: AsyncSession, deal_id: uuid.UUID) -> date:
    """The purchase contract's last shipment date: what the seller promised."""
    purchase = await db.scalar(select(DealDocument).where(
        DealDocument.deal_id == deal_id, DealDocument.kind == "contract", DealDocument.side == "seller",
        DealDocument.status == "effective",
    ))
    if purchase is None:
        raise Conflict("This deal has no purchase contract in effect.")
    return date.fromisoformat(str(purchase.terms["shipment_to"]))


async def open_risk(db: AsyncSession, deal_id: uuid.UUID) -> ShipmentRisk | None:
    return await db.scalar(select(ShipmentRisk).where(ShipmentRisk.deal_id == deal_id, ShipmentRisk.cleared_at.is_(None)))


async def post_update(db: AsyncSession, user: User, code: str, ready_date: date, note: str) -> Posted:
    """The seller's expected ready date. The caller commits."""
    p = await chat.party(db, user, code)
    if p.side != "seller":
        raise NotFound("Deal not found.")
    if p.deal.status not in PRODUCING:
        raise Conflict("Production updates are for deals between contract and inspection.")
    await get_limiter().check(UPDATE_LIMIT, str(user.id))
    result = leakfilter.check(note, await masking.legal_name_for_text_check(db, user.business_id))
    if result.verdict is leakfilter.Verdict.BLOCKED:
        raise BadRequest(f"Not sent: remove the {', '.join(result.reasons)}. Corridor One X carries every contact.")
    now = utcnow()
    update = ProductionUpdate(id=uuid.uuid4(), deal_id=p.deal.id, ready_date=ready_date, note=note,
                              flags=list(result.reasons), author_user_id=user.id, created_at=now)
    db.add(update)
    await db.flush()
    latest = await latest_shipment(db, p.deal.id)
    risk = await open_risk(db, p.deal.id)
    if ready_date > latest and risk is None:
        days = int(await settings_source.setting(db, seed.FM_NOTICE_DAYS))
        risk = ShipmentRisk(id=uuid.uuid4(), deal_id=p.deal.id, update_id=update.id, ready_date=ready_date,
                            latest_shipment=latest, flagged_at=now, notice_due_at=now + timedelta(days=days))
        db.add(risk)
        db.add(_note_event(p.deal, "shipment_at_risk", Actor.user(user.id),
                           {"ready_date": ready_date.isoformat(), "latest_shipment": latest.isoformat()}))
    elif ready_date > latest:
        risk.ready_date = ready_date
    elif risk is not None:
        # Back inside the window: the risk ends; a notice missed stays on record.
        risk.cleared_at = now
        risk = None
    await db.flush()
    return Posted(update, risk, result.verdict is leakfilter.Verdict.REVIEW)


async def file_notice(db: AsyncSession, user: User, code: str, reason: str) -> ShipmentRisk:
    """The seller's force-majeure notice against the open risk. Late notice
    is still taken, and the missed deadline stays recorded."""
    p = await chat.party(db, user, code)
    if p.side != "seller":
        raise NotFound("Deal not found.")
    risk = await open_risk(db, p.deal.id)
    if risk is None:
        raise Conflict("There's no shipment at risk on this deal to give notice for.")
    if risk.notice_filed_at is not None:
        raise Conflict("Notice has already been given.")
    risk.notice_filed_at, risk.notice_reason = utcnow(), reason
    db.add(_note_event(p.deal, "force_majeure_notice", Actor.user(user.id), {"late": risk.notice_missed_at is not None}))
    return risk


async def record_missed_notices(db: AsyncSession, now: datetime | None = None) -> int:
    """Hourly: a deadline passed with no notice is written down, once."""
    now = now or utcnow()
    risks = list(await db.scalars(select(ShipmentRisk).where(
        ShipmentRisk.cleared_at.is_(None), ShipmentRisk.notice_filed_at.is_(None),
        ShipmentRisk.notice_missed_at.is_(None), ShipmentRisk.notice_due_at <= now,
    )))
    for risk in risks:
        risk.notice_missed_at = now
        deal = await db.get(Deal, risk.deal_id)
        db.add(_note_event(deal, "fm_notice_absent", Actor.system(),
                           {"due": risk.notice_due_at.isoformat(), "ready_date": risk.ready_date.isoformat()}))
    return len(risks)


def _note_event(deal: Deal, action: str, actor: Actor, details: dict) -> DealEvent:
    """A fact on the deal's audit trail that doesn't change its status."""
    return DealEvent(deal_id=deal.id, from_status=deal.status, to_status=deal.status, action=action,
                     actor_type=actor.type, actor_id=actor.id, details=details)


async def updates_of(db: AsyncSession, deal_id: uuid.UUID) -> list[ProductionUpdate]:
    return list(await db.scalars(
        select(ProductionUpdate).where(ProductionUpdate.deal_id == deal_id).order_by(ProductionUpdate.created_at.desc())
    ))
