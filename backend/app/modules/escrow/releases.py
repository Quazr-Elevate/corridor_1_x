"""Escrow releases (CX-113, A-084).

On escrow terms the buyer's deposit sits in ``buyer_escrow`` until it is
released against the sale in two stages: the first once the goods have
shipped, the second, the retention share, once the buyer has accepted
them. Finance asks for a release; it moves only after a finance manager and
logistics have each approved it, as two different people, neither of them
the one who asked. Money itself moves in the bank portal (record only,
A-083); the ledger records that the deposit now pays the sale."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.time import utcnow
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.escrow import EscrowRelease, ReleaseApproval
from app.models.payment import PaymentMilestone
from app.modules.ledger import service as ledger
from app.modules.ledger.service import Line
from app.modules.rfq import seed
from app.modules.rfq import service as settings_source

#: Where a deal must be for each stage. A dispute holds both until it is settled.
STAGE_STATUSES = {
    1: frozenset({S.SHIPPED, S.ARRIVED, S.DELIVERED, S.ACCEPTED, S.SETTLED}),
    2: frozenset({S.ACCEPTED, S.SETTLED}),
}
STAGE_WAITS_FOR = {1: "the goods have shipped", 2: "the buyer has accepted the goods"}


@dataclass(frozen=True)
class Decision:
    release: EscrowRelease
    deal: Deal
    released: bool


async def funding_of(db: AsyncSession, deal_id: uuid.UUID) -> PaymentMilestone | None:
    """The buyer's escrow deposit milestone, if the deal is on escrow terms."""
    return await db.scalar(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal_id, PaymentMilestone.leg == "buyer",
        PaymentMilestone.kind == "escrow_funding",
    ))


async def stage_amounts(db: AsyncSession, deposit_minor: int) -> tuple[int, int]:
    """Stage 1 and stage 2 of a deposit: stage 2 is the retention share,
    rounded down; stage 1 the rest, so the two always add up to the deposit."""
    pct = Decimal(await settings_source.setting(db, seed.RETENTION_PCT))
    second = int(Decimal(deposit_minor) * pct / 100)
    return deposit_minor - second, second


async def request(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, stage: int) -> EscrowRelease:
    """Finance asks for a stage's release. Refused unless the deposit has
    cleared, the deal has reached the stage, and stage 1 went first."""
    if stage not in STAGE_STATUSES:
        raise Conflict("A release is stage 1 or stage 2.")
    funding = await funding_of(db, deal.id)
    if funding is None:
        raise Conflict("This deal isn't on escrow terms.")
    if funding.status != "cleared":
        raise Conflict("The buyer's escrow deposit hasn't been received, so nothing can be released.")
    if deal.status not in STAGE_STATUSES[stage]:
        raise Conflict(f"Stage {stage} can be released only once {STAGE_WAITS_FOR[stage]}.")
    releases = await of_deal(db, deal.id)
    if any(r.stage == stage and r.status != "rejected" for r in releases):
        raise Conflict(f"Stage {stage} has already been asked for.")
    if stage == 2 and not any(r.stage == 1 and r.status == "released" for r in releases):
        raise Conflict("Release stage 1 first.")
    amounts = await stage_amounts(db, funding.amount_minor)
    release = EscrowRelease(
        id=uuid.uuid4(), deal_id=deal.id, stage=stage, amount_minor=amounts[stage - 1], currency=funding.currency,
        status="requested", requested_by=admin_id, requested_at=utcnow(),
    )
    db.add(release)
    await db.flush()
    return release


async def decide(db: AsyncSession, admin_id: uuid.UUID, release_id: uuid.UUID | None, *, side: str,
                 approve: bool, note: str) -> Decision:
    """One side's answer. A refusal ends the request (finance may ask again);
    the second approval releases the money."""
    release = await db.get(EscrowRelease, release_id, with_for_update=True) if release_id else None
    if release is None:
        raise NotFound("Escrow release not found.")
    if release.status != "requested":
        raise Conflict("This release has already been decided.")
    if release.requested_by == admin_id:
        raise Forbidden("You asked for this release, so someone else must approve it.")
    approvals = await approvals_of(db, release.id)
    if any(a.side == side for a in approvals):
        raise Conflict(f"The {side} approval has already been given.")
    if any(a.admin_id == admin_id for a in approvals):
        raise Forbidden("You've already approved this release for the other side. Two different people must approve it.")
    deal = await db.get(Deal, release.deal_id)
    if not approve:
        release.status, release.rejected_reason = "rejected", note
        return Decision(release, deal, False)
    db.add(ReleaseApproval(id=uuid.uuid4(), release_id=release.id, side=side, admin_id=admin_id, note=note))
    if len(approvals) + 1 < 2:
        await db.flush()
        return Decision(release, deal, False)
    # The deal may have moved since the request (a dispute opened, say).
    if deal.status not in STAGE_STATUSES[release.stage]:
        raise Conflict(f"Stage {release.stage} can be released only once {STAGE_WAITS_FOR[release.stage]}.")
    release.status, release.released_at = "released", utcnow()
    await ledger.post(
        db, kind="escrow_release", memo=f"{deal.code}: escrow release {release.stage}", deal_id=deal.id,
        idempotency_key=f"release:{release.id}", reference=("escrow_release", str(release.id)), admin_id=admin_id,
        lines=[
            Line("buyer_escrow", release.amount_minor, release.currency, "buyer"),
            Line("buyer_receivable", -release.amount_minor, release.currency, "buyer"),
        ],
    )
    await db.flush()
    return Decision(release, deal, True)


async def of_deal(db: AsyncSession, deal_id: uuid.UUID) -> list[EscrowRelease]:
    return list(await db.scalars(
        select(EscrowRelease).where(EscrowRelease.deal_id == deal_id).order_by(EscrowRelease.stage, EscrowRelease.requested_at)
    ))


async def approvals_of(db: AsyncSession, release_id: uuid.UUID) -> list[ReleaseApproval]:
    return list(await db.scalars(
        select(ReleaseApproval).where(ReleaseApproval.release_id == release_id).order_by(ReleaseApproval.created_at)
    ))


async def waiting(db: AsyncSession) -> list[tuple[EscrowRelease, Deal]]:
    """Releases waiting for an approval, oldest first."""
    rows = await db.execute(
        select(EscrowRelease, Deal).join(Deal, Deal.id == EscrowRelease.deal_id)
        .where(EscrowRelease.status == "requested").order_by(EscrowRelease.requested_at)
    )
    return [(r, d) for r, d in rows.all()]
