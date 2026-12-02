"""Ratings after a deal closes (M6 · S13, CX-126, A-088).

Once a deal is CLOSED each side rates the other's company 1 to 5, with an
optional comment through the leak filter, and can change it for
``EDIT_DAYS`` after the close; then it locks. A company's average counts
only locked ratings and is shown only from ``MIN_RATINGS`` of them, so a
score can't be traced to one deal. Nobody sees what the other side wrote
about them on a deal."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequest, Conflict
from app.core.time import ensure_aware, utcnow
from app.models.deal import Deal, DealEvent
from app.models.deal import DealStatus as S
from app.models.rating import DealRating
from app.models.user import User
from app.modules.masking import service as masking
from app.modules.negotiation import service as chat
from app.shared import leakfilter

EDIT_DAYS = 30
MIN_RATINGS = 3


@dataclass(frozen=True)
class Own:
    deal: Deal
    rating: DealRating | None
    locks_at: datetime | None

    @property
    def editable(self) -> bool:
        return self.locks_at is not None and utcnow() < self.locks_at


@dataclass(frozen=True)
class Aggregate:
    company_code: str
    average: float | None
    count: int | None


async def _closed_at(db: AsyncSession, deal: Deal) -> datetime | None:
    at = await db.scalar(select(func.max(DealEvent.created_at)).where(
        DealEvent.deal_id == deal.id, DealEvent.to_status == S.CLOSED))
    return ensure_aware(at) if at else None


async def own(db: AsyncSession, user: User, code: str) -> tuple[Own, str]:
    """The caller's rating on this deal, and its side; strangers get 404."""
    p = await chat.party(db, user, code)
    rating = await db.scalar(select(DealRating).where(
        DealRating.deal_id == p.deal.id, DealRating.rater_business_id == user.business_id))
    if rating is not None:
        return Own(p.deal, rating, ensure_aware(rating.locks_at)), p.side
    closed = await _closed_at(db, p.deal) if p.deal.status == S.CLOSED else None
    return Own(p.deal, None, closed + timedelta(days=EDIT_DAYS) if closed else None), p.side


async def rate(db: AsyncSession, user: User, code: str, score: int, comment: str | None) -> Own:
    """Rate the other side's company, or change the rating while it is open."""
    current, side = await own(db, user, code)
    if current.locks_at is None:
        raise Conflict("You can rate the other company once the deal is closed.")
    if not current.editable:
        raise Conflict(f"Ratings on this deal locked on {current.locks_at:%d %b %Y}.")
    if comment:
        found = leakfilter.check(comment, await masking.legal_name_for_text_check(db, user.business_id))
        if found.blocked:
            raise BadRequest(f"Remove the {', '.join(found.reasons)}. Corridor One X carries every contact.")
    deal, now = current.deal, utcnow()
    rating = current.rating
    if rating is None:
        rating = DealRating(
            id=uuid.uuid4(), deal_id=deal.id, rater_business_id=user.business_id, rater_side=side,
            rated_business_id=deal.seller_business_id if side == "buyer" else deal.buyer_business_id,
            locks_at=current.locks_at, created_at=now,
        )
        db.add(rating)
    rating.score, rating.comment, rating.rated_by_user_id, rating.updated_at = score, comment or None, user.id, now
    await db.flush()
    return Own(deal, rating, current.locks_at)


async def aggregate(db: AsyncSession, company_code: str) -> Aggregate:
    """A company's locked ratings, or nothing until there are enough of them."""
    business = await masking.business_by_code(db, company_code)
    count, average = (await db.execute(select(func.count(DealRating.id), func.avg(DealRating.score)).where(
        DealRating.rated_business_id == business.id, DealRating.locks_at <= utcnow()))).one()
    if count < MIN_RATINGS:
        return Aggregate(business.company_code, None, None)
    return Aggregate(business.company_code, round(float(average), 1), int(count))
