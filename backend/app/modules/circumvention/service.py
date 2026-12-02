"""Keeping trade inside Corridor One X (M6 · S14, CX-127, A-088).

The pair watch notices a buyer and seller who traded here and have gone
quiet for longer than the reorder cycle, and puts them in the desk's queue;
it never acts on its own. A trader can report that the other side of a deal
approached it to trade directly. A desk manager confirms or rejects the
report: a confirmed one earns the reporter credits and flags the other
company, whose future term sheets then need escrow or a letter of credit
on its side until a desk manager lifts the flag."""
from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequest, Conflict, NotFound
from app.core.time import ensure_aware, utcnow
from app.models.business import Business
from app.models.compliance import ApproachReport, PairWatch
from app.models.deal import Deal, DealEvent
from app.models.deal import DealStatus as S
from app.models.user import User
from app.modules.credits import service as credits
from app.modules.negotiation import service as chat
from app.modules.rfq.service import setting

#: Terms a flagged company must take on its side of a deal.
SECURED_TERMS = ("escrow", "lc_sight", "lc_usance")


# ── Pair watch ───────────────────────────────────────────────────────


async def sweep(db: AsyncSession) -> int:
    """Flag each pair whose last closed deal is older than the reorder cycle
    and who have nothing newer on the go. Returns how many were flagged."""
    cycle = int(await setting(db, "reorder_cycle_days"))
    cutoff = utcnow() - timedelta(days=cycle)
    closes = (
        select(Deal.buyer_business_id, Deal.seller_business_id, func.count(Deal.id.distinct()).label("n"),
               func.max(DealEvent.created_at).label("last"))
        .join(DealEvent, (DealEvent.deal_id == Deal.id) & (DealEvent.to_status == S.CLOSED))
        .where(Deal.status == S.CLOSED)
        .group_by(Deal.buyer_business_id, Deal.seller_business_id)
    )
    flagged = 0
    for buyer, seller, n, last in (await db.execute(closes)).all():
        last = ensure_aware(last)
        if last > cutoff:
            continue
        newer = await db.scalar(select(Deal.id).where(
            Deal.buyer_business_id == buyer, Deal.seller_business_id == seller, Deal.created_at > last).limit(1))
        if newer is not None:
            continue
        # Already flagged for this quiet spell, open or worked.
        seen = await db.scalar(select(PairWatch.id).where(
            PairWatch.buyer_business_id == buyer, PairWatch.seller_business_id == seller,
            PairWatch.last_closed_at >= last).limit(1))
        if seen is None and await db.scalar(select(PairWatch.id).where(
                PairWatch.buyer_business_id == buyer, PairWatch.seller_business_id == seller,
                PairWatch.status == "open")) is None:
            db.add(PairWatch(id=uuid.uuid4(), buyer_business_id=buyer, seller_business_id=seller, deals_closed=n,
                             last_closed_at=last, status="open", flagged_at=utcnow()))
            flagged += 1
    await db.flush()
    return flagged


async def open_watches(db: AsyncSession) -> list[tuple[PairWatch, str | None, str | None]]:
    rows = await db.execute(select(PairWatch).where(PairWatch.status == "open").order_by(PairWatch.last_closed_at))
    out = []
    for (w,) in rows.all():
        out.append((w, await company_code(db, w.buyer_business_id), await company_code(db, w.seller_business_id)))
    return out


async def company_code(db: AsyncSession, business_id: uuid.UUID) -> str | None:
    return await db.scalar(select(Business.company_code).where(Business.id == business_id))


async def resolve_watch(db: AsyncSession, admin_id: uuid.UUID, watch_id: uuid.UUID | None, outcome: str,
                        note: str) -> PairWatch:
    watch = await db.get(PairWatch, watch_id, with_for_update=True) if watch_id else None
    if watch is None:
        raise NotFound("Pair watch not found.")
    if watch.status != "open":
        raise Conflict("This pair has already been followed up.")
    watch.status, watch.resolved_at, watch.resolved_by, watch.note = outcome, utcnow(), admin_id, note
    return watch


# ── Approach reports ─────────────────────────────────────────────────


async def report(db: AsyncSession, user: User, code: str, description: str) -> ApproachReport:
    """The caller says the other side of this deal approached it directly."""
    p = await chat.party(db, user, code)
    other = p.deal.seller_business_id if p.side == "buyer" else p.deal.buyer_business_id
    if other is None:
        raise Conflict("This deal has no other side yet.")
    if await db.scalar(select(ApproachReport.id).where(
            ApproachReport.deal_id == p.deal.id, ApproachReport.reporter_business_id == user.business_id,
            ApproachReport.status == "open")):
        raise Conflict("You've already reported this; the desk is looking into it.")
    item = ApproachReport(id=uuid.uuid4(), deal_id=p.deal.id, reporter_business_id=user.business_id,
                          reported_business_id=other, reported_by_user_id=user.id, description=description,
                          status="open", created_at=utcnow())
    db.add(item)
    await db.flush()
    return item


async def own_reports(db: AsyncSession, user: User) -> list[tuple[ApproachReport, Deal]]:
    rows = await db.execute(select(ApproachReport, Deal).join(Deal, Deal.id == ApproachReport.deal_id)
                            .where(ApproachReport.reporter_business_id == user.business_id)
                            .order_by(ApproachReport.created_at.desc()))
    return [(r, d) for r, d in rows.all()]


async def reports(db: AsyncSession, status: str) -> list[tuple[ApproachReport, Deal]]:
    rows = await db.execute(select(ApproachReport, Deal).join(Deal, Deal.id == ApproachReport.deal_id)
                            .where(ApproachReport.status == status).order_by(ApproachReport.created_at))
    return [(r, d) for r, d in rows.all()]


async def _open_report(db: AsyncSession, report_id: uuid.UUID | None) -> ApproachReport:
    item = await db.get(ApproachReport, report_id, with_for_update=True) if report_id else None
    if item is None:
        raise NotFound("Report not found.")
    if item.status != "open":
        raise Conflict("This report has already been decided.")
    return item


async def confirm(db: AsyncSession, admin_id: uuid.UUID, report_id: uuid.UUID | None, note: str) -> ApproachReport:
    """Credit the reporter and flag the other company, in one transaction."""
    item = await _open_report(db, report_id)
    amount = int(await setting(db, "report_credit"))
    if amount > 0:
        await credits.grant(db, item.reporter_business_id, amount, idempotency_key=f"approach_report:{item.id}",
                            reference=("approach_report", str(item.id)), note="Reported a direct approach")
    reported = await db.get(Business, item.reported_business_id, with_for_update=True)
    if reported.circumvention_flagged_at is None:
        reported.circumvention_flagged_at = utcnow()
    reported.circumvention_note = note
    item.status, item.decided_at, item.decided_by, item.decision_note, item.credited = (
        "confirmed", utcnow(), admin_id, note, amount)
    return item


async def reject(db: AsyncSession, admin_id: uuid.UUID, report_id: uuid.UUID | None, note: str) -> ApproachReport:
    item = await _open_report(db, report_id)
    item.status, item.decided_at, item.decided_by, item.decision_note = "rejected", utcnow(), admin_id, note
    return item


async def lift_flag(db: AsyncSession, business: Business) -> None:
    if business.circumvention_flagged_at is None:
        raise Conflict("This company isn't flagged.")
    business.circumvention_flagged_at, business.circumvention_note = None, None


async def check_terms(db: AsyncSession, deal: Deal, buyer_terms: str, seller_terms: str) -> None:
    """A flagged company's side of a term sheet must be secured: escrow or a letter of credit."""
    for side, business_id, terms in (("buyer", deal.buyer_business_id, buyer_terms),
                                     ("seller", deal.seller_business_id, seller_terms)):
        if business_id is None:
            continue
        flagged = await db.scalar(select(Business.circumvention_flagged_at).where(Business.id == business_id))
        if flagged is not None and terms not in SECURED_TERMS:
            raise BadRequest(f"The {side} is flagged for trading around Corridor One X, so its payment terms "
                             "must be escrow or a letter of credit.")
