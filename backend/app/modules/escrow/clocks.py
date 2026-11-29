"""Merchanting clocks and the default counter (CX-114, A-084).

A merchanting trade must complete within a set time of the contracts taking
effect, and Corridor One X's outlay (money paid to the seller before the
buyer has paid) must be recovered within the outlay cap. Both limits come
from the AD bank's rules and are settings (to be confirmed). The hourly
job warns finance a month before a deadline, records a default when one
passes, and raises an alert of its own at the second default in twelve
months, since repeated defaults risk caution-listing."""
from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.core.time import add_months, ensure_aware, utcnow
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.escrow import FinanceAlert, MerchantingClock
from app.models.payment import PaymentMilestone
from app.modules.rfq import seed
from app.modules.rfq import service as settings_source

log = logging.getLogger(__name__)

WARN_BEFORE = timedelta(days=30)
DEFAULT_WINDOW = timedelta(days=365)
#: A deal in one of these has completed, as far as the completion clock goes.
FINISHED = frozenset({S.SETTLED, S.CLOSED, S.CANCELLED})
LABELS = {"completion": "completion", "outlay": "outlay recovery"}


@dataclass(frozen=True)
class SweepResult:
    completed: int
    warned: int
    defaulted: int


async def _start(db: AsyncSession, deal: Deal, kind: str, at: datetime, months: int) -> MerchantingClock:
    existing = await db.scalar(select(MerchantingClock).where(
        MerchantingClock.deal_id == deal.id, MerchantingClock.kind == kind
    ))
    if existing is not None:
        return existing
    clock = MerchantingClock(id=uuid.uuid4(), deal_id=deal.id, kind=kind, started_at=at, deadline_at=add_months(at, months))
    db.add(clock)
    await db.flush()
    return clock


async def start_completion(db: AsyncSession, deal: Deal, at: datetime) -> MerchantingClock:
    """Started when the contracts take effect. Once per deal."""
    months = int(await settings_source.setting(db, seed.COMPLETION_MONTHS))
    return await _start(db, deal, "completion", at, months)


async def start_outlay(db: AsyncSession, deal: Deal, at: datetime) -> MerchantingClock:
    """Started by Corridor One X's first payment to the seller (the seller
    payout, CX-121). Later payments leave it where it is."""
    months = int(await settings_source.setting(db, seed.OUTLAY_CAP_MONTHS))
    return await _start(db, deal, "outlay", at, months)


async def _finished(db: AsyncSession, clock: MerchantingClock, deal: Deal) -> bool:
    if clock.kind == "completion":
        return deal.status in FINISHED
    # The outlay is recovered once nothing the buyer owes is still open.
    still_open = await db.scalar(select(func.count()).select_from(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.leg == "buyer", PaymentMilestone.status == "open",
    ))
    return still_open == 0


def _alert(db: AsyncSession, kind: str, deal: Deal | None, message: str) -> None:
    db.add(FinanceAlert(id=uuid.uuid4(), kind=kind, deal_id=deal.id if deal else None, message=message[:300]))


async def defaults_within(db: AsyncSession, now: datetime) -> int:
    """Deadlines missed in the twelve months to ``now``."""
    return int(await db.scalar(select(func.count()).select_from(MerchantingClock).where(
        MerchantingClock.defaulted_at.is_not(None), MerchantingClock.defaulted_at > now - DEFAULT_WINDOW,
    )) or 0)


async def sweep(db: AsyncSession, now: datetime | None = None) -> SweepResult:
    """Run by the hourly job. Each warning and default is recorded once."""
    now = now or utcnow()
    completed = warned = defaulted = 0
    clocks = list(await db.scalars(select(MerchantingClock).where(MerchantingClock.completed_at.is_(None))))
    for clock in clocks:
        deal = await db.get(Deal, clock.deal_id)
        if await _finished(db, clock, deal):
            clock.completed_at = now
            completed += 1
            continue
        if clock.defaulted_at is not None:
            continue
        deadline = ensure_aware(clock.deadline_at)
        label = LABELS[clock.kind]
        if now >= deadline:
            clock.defaulted_at = now
            defaulted += 1
            _alert(db, "deadline_missed", deal,
                   f"{deal.code}: the {label} deadline of {deadline:%d %b %Y} has passed. This counts as a default.")
            await db.flush()
            count = await defaults_within(db, now)
            log.warning("merchanting_default deal=%s kind=%s defaults_12m=%s", deal.code, clock.kind, count)
            if count >= 2:
                _alert(db, "second_default", deal,
                       f"{count} merchanting defaults in the last twelve months. A third risks caution-listing by the bank.")
        elif clock.warned_at is None and now >= deadline - WARN_BEFORE:
            clock.warned_at = now
            warned += 1
            _alert(db, "deadline_near", deal, f"{deal.code}: the {label} deadline is {deadline:%d %b %Y}.")
    await db.flush()
    return SweepResult(completed, warned, defaulted)


async def of_deal(db: AsyncSession, deal_id: uuid.UUID) -> list[MerchantingClock]:
    return list(await db.scalars(
        select(MerchantingClock).where(MerchantingClock.deal_id == deal_id).order_by(MerchantingClock.kind)
    ))


async def running(db: AsyncSession) -> list[tuple[MerchantingClock, Deal]]:
    """Clocks still running, nearest deadline first."""
    rows = await db.execute(
        select(MerchantingClock, Deal).join(Deal, Deal.id == MerchantingClock.deal_id)
        .where(MerchantingClock.completed_at.is_(None)).order_by(MerchantingClock.deadline_at)
    )
    return [(c, d) for c, d in rows.all()]


async def open_alerts(db: AsyncSession) -> list[tuple[FinanceAlert, Deal | None]]:
    rows = await db.execute(
        select(FinanceAlert, Deal).outerjoin(Deal, Deal.id == FinanceAlert.deal_id)
        .where(FinanceAlert.acknowledged_at.is_(None)).order_by(FinanceAlert.created_at.desc())
    )
    return [(a, d) for a, d in rows.all()]


async def acknowledge(db: AsyncSession, admin_id: uuid.UUID, alert_id: uuid.UUID | None) -> FinanceAlert:
    alert = await db.get(FinanceAlert, alert_id) if alert_id else None
    if alert is None:
        raise NotFound("Alert not found.")
    if alert.acknowledged_at is not None:
        raise Conflict("This alert has already been acknowledged.")
    alert.acknowledged_at, alert.acknowledged_by = utcnow(), admin_id
    return alert
