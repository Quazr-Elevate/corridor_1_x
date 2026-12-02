"""/deals/{code}/rating and /companies/{code}/rating (CX-126, A-088)."""
from __future__ import annotations

from fastapi import APIRouter

from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.ratings import service
from app.modules.ratings.schemas import CompanyRatingOut, OwnRatingOut, RatingIn

router = APIRouter(tags=["ratings"])


def _out(o: service.Own) -> OwnRatingOut:
    r = o.rating
    return OwnRatingOut(deal_code=o.deal.code, can_rate=o.editable, locks_at=o.locks_at,
                        score=r.score if r else None, comment=r.comment if r else None,
                        updated_at=r.updated_at if r else None)


@router.get("/deals/{code}/rating", response_model=OwnRatingOut, response_model_by_alias=True)
async def own_rating(code: str, user: CurrentUser, db: DbSession) -> OwnRatingOut:
    """Whether the caller can rate the other company on this deal, and its rating so far."""
    found, _ = await service.own(db, user, code)
    return _out(found)


@router.put("/deals/{code}/rating", response_model=OwnRatingOut, response_model_by_alias=True)
async def rate(code: str, payload: RatingIn, user: CurrentUser, db: DbSession) -> OwnRatingOut:
    """Rate the other company 1 to 5; changeable for 30 days after the deal closes."""
    found = await service.rate(db, user, code, payload.score, payload.comment)
    await db.commit()
    return _out(found)


@router.get("/companies/{company_code}/rating", response_model=CompanyRatingOut, response_model_by_alias=True)
async def company_rating(company_code: str, _: CurrentUser, db: DbSession) -> CompanyRatingOut:
    """The average of a company's locked ratings, shown from three of them."""
    a = await service.aggregate(db, company_code)
    return CompanyRatingOut(company_code=a.company_code, rated=a.average is not None, average=a.average, count=a.count)
