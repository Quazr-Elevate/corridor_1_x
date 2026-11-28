"""Releasing the buyer's title documents (M5 · S12, CX-120, A-087).

The B/L is title to the goods: under cash against documents the buyer must
not hold it before paying. A release is requested by finance and approved
by a finance manager and by logistics, two people, neither the requester.
The funds check runs at the request and again at the final approval, for
every caller: nothing is sent while a buyer milestone gated ``ship`` or
``release_documents`` is still open. Until a release is sent the buyer's
own B/L and insurance certificate are withheld from it."""
from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.time import utcnow
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.execution import DocumentRelease, DocumentReleaseApproval
from app.models.payment import PaymentMilestone

#: Milestones that must be paid before the documents go.
GATES = ("start_production", "ship", "release_documents")
#: The buyer's documents that carry title or cover; withheld until released.
WITHHELD = ("bill_of_lading", "insurance")
RELEASABLE = frozenset({S.SHIPPED, S.ARRIVED, S.DELIVERED, S.ACCEPTED, S.SETTLED})


@dataclass(frozen=True)
class Decision:
    release: DocumentRelease
    deal: Deal
    sent: bool


async def unpaid(db: AsyncSession, deal_id: uuid.UUID) -> list[PaymentMilestone]:
    """Buyer milestones that still stand between the buyer and its documents."""
    return list(await db.scalars(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal_id, PaymentMilestone.leg == "buyer",
        PaymentMilestone.gate.in_(GATES), PaymentMilestone.status != "cleared",
    )))


async def _check_funds(db: AsyncSession, deal: Deal) -> None:
    waiting = await unpaid(db, deal.id)
    if waiting:
        kinds = ", ".join(sorted({m.kind.replace("_", " ") for m in waiting}))
        raise Conflict(f"The buyer's {kinds} hasn't cleared, so the documents can't be released.")


async def released(db: AsyncSession, deal_id: uuid.UUID) -> bool:
    return await db.scalar(select(DocumentRelease.id).where(
        DocumentRelease.deal_id == deal_id, DocumentRelease.status == "sent")) is not None


async def current(db: AsyncSession, deal_id: uuid.UUID) -> DocumentRelease | None:
    return await db.scalar(select(DocumentRelease).where(
        DocumentRelease.deal_id == deal_id, DocumentRelease.status != "rejected"))


async def request(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> DocumentRelease:
    if deal.status not in RELEASABLE:
        raise Conflict("Documents are released once the goods have shipped.")
    await _check_funds(db, deal)
    if await current(db, deal.id) is not None:
        raise Conflict("A document release has already been asked for on this deal.")
    release = DocumentRelease(id=uuid.uuid4(), deal_id=deal.id, status="requested", requested_by=admin_id,
                              requested_at=utcnow())
    db.add(release)
    await db.flush()
    return release


async def approvals_of(db: AsyncSession, release_id: uuid.UUID) -> list[DocumentReleaseApproval]:
    return list(await db.scalars(select(DocumentReleaseApproval).where(
        DocumentReleaseApproval.release_id == release_id).order_by(DocumentReleaseApproval.created_at)))


async def decide(db: AsyncSession, admin_id: uuid.UUID, release_id: uuid.UUID | None, *, side: str,
                 approve: bool, note: str) -> Decision:
    release = await db.get(DocumentRelease, release_id, with_for_update=True) if release_id else None
    if release is None:
        raise NotFound("Document release not found.")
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
    db.add(DocumentReleaseApproval(id=uuid.uuid4(), release_id=release.id, side=side, admin_id=admin_id, note=note))
    if len(approvals) + 1 < 2:
        await db.flush()
        return Decision(release, deal, False)
    # The funds and the deal are checked again at the moment of sending.
    if deal.status not in RELEASABLE:
        raise Conflict("Documents are released once the goods have shipped.")
    await _check_funds(db, deal)
    release.status, release.sent_at = "sent", utcnow()
    await db.flush()
    return Decision(release, deal, True)
