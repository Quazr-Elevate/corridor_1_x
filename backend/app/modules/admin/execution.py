"""/admin/deals/{code}/production — logistics' side of production (CX-115, A-086)."""
from __future__ import annotations

from fastapi import APIRouter

from app.modules.admin import service as audit
from app.modules.admin.deps import CanManageExecution, CanViewExecution
from app.modules.auth.deps import DbSession
from app.modules.execution import production
from app.modules.execution.schemas import NoteIn, ProductionOut
from app.modules.execution.views import production_out
from app.modules.negotiation import service as deals

router = APIRouter()


@router.get("/deals/{code}/production", response_model=ProductionOut, response_model_by_alias=True)
async def deal_production(code: str, _: CanViewExecution, db: DbSession) -> ProductionOut:
    """The seller's ready dates, newest first, and any shipment at risk."""
    return await production_out(db, await deals.deal_by_code(db, code))


@router.post("/deals/{code}/production-started", response_model=ProductionOut, response_model_by_alias=True)
async def production_started(code: str, payload: NoteIn, admin: CanManageExecution, db: DbSession) -> ProductionOut:
    """Logistics confirms the seller has started (ADVANCE_PAID → IN_PRODUCTION)."""
    deal = await deals.deal_by_code(db, code)
    production.start_production(db, admin.id, deal, payload.note)
    audit.record_action(db, admin=admin, action="deal.production_started", target_type="deal", target_id=deal.id,
                        reason=payload.note)
    await db.commit()
    return await production_out(db, deal)
