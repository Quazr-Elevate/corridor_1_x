"""/deals/{code}/production — the seller's ready dates and force-majeure
notice (CX-115, A-086). The buyer has no route here: production is between
the seller and Corridor One X."""
from __future__ import annotations

from fastapi import APIRouter

from app.core.errors import NotFound
from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.execution import production
from app.modules.execution.schemas import ForceMajeureNoticeIn, ProductionOut, ProductionUpdateIn
from app.modules.execution.views import production_out
from app.modules.negotiation import service as chat

router = APIRouter(prefix="/deals", tags=["deals"])


async def _seller_deal(db, user, code):
    p = await chat.party(db, user, code)
    if p.side != "seller":
        raise NotFound("Deal not found.")
    return p.deal


@router.get("/{code}/production", response_model=ProductionOut, response_model_by_alias=True)
async def own_production(code: str, user: CurrentUser, db: DbSession) -> ProductionOut:
    return await production_out(db, await _seller_deal(db, user, code))


@router.post("/{code}/production-updates", response_model=ProductionOut, response_model_by_alias=True, status_code=201)
async def post_production_update(code: str, payload: ProductionUpdateIn, user: CurrentUser, db: DbSession) -> ProductionOut:
    """When the goods will be ready. A date after the contract's latest
    shipment date puts the shipment at risk and starts the notice clock."""
    await production.post_update(db, user, code, payload.ready_date, payload.note)
    await db.commit()
    return await production_out(db, await _seller_deal(db, user, code))


@router.post("/{code}/force-majeure-notice", response_model=ProductionOut, response_model_by_alias=True)
async def force_majeure_notice(code: str, payload: ForceMajeureNoticeIn, user: CurrentUser, db: DbSession) -> ProductionOut:
    """The seller's notice that an event outside its control delays shipment."""
    await production.file_notice(db, user, code, payload.reason)
    await db.commit()
    return await production_out(db, await _seller_deal(db, user, code))
