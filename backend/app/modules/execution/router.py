"""/deals/{code}/… — the seller's ready dates and force-majeure notice
(CX-115; the buyer has no route there), and each party's own shipping
documents (CX-117) and timeline (CX-119), A-086; acceptance and claims
(CX-122), A-087."""
from __future__ import annotations

from fastapi import APIRouter, Response

from app.core.errors import NotFound
from app.core.logging import note_download
from app.core.security import parse_uuid
from app.models.deal import Deal
from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.execution import (
    acceptance,
    document_release,
    production,
    shipping,
    timeline,
)
from app.modules.execution.schemas import (
    AcceptanceOut,
    ClaimIn,
    ForceMajeureNoticeIn,
    PartyDocumentOut,
    ProductionOut,
    ProductionUpdateIn,
    TimelineOut,
    TimelineStepOut,
)
from app.modules.execution.views import acceptance_out, production_out
from app.modules.negotiation import service as chat
from app.shared.files import file_response
from app.shared.schemas import ItemList, item_list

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


async def _withheld(db, p) -> tuple[str, ...]:
    """The buyer gets its B/L and insurance only once they are released (CX-120)."""
    if p.side == "buyer" and not await document_release.released(db, p.deal.id):
        return document_release.WITHHELD
    return ()


@router.get("/{code}/shipping-documents", response_model=ItemList[PartyDocumentOut], response_model_by_alias=True)
async def own_shipping_documents(code: str, user: CurrentUser, db: DbSession) -> ItemList[PartyDocumentOut]:
    """This party's own leg only: never the other leg's B/L number (CX-117, CX-119)."""
    p = await chat.party(db, user, code)
    hidden = await _withheld(db, p)
    return item_list([PartyDocumentOut(id=str(d.id), kind=d.kind, number=d.number, created_at=d.created_at)
                      for d in await shipping.documents_of(db, p.deal.id, leg=p.side) if d.kind not in hidden])


@router.get("/{code}/shipping-documents/{document_id}/file")
async def own_shipping_document_file(code: str, document_id: str, user: CurrentUser, db: DbSession) -> Response:
    p = await chat.party(db, user, code)
    doc, data, filename = await shipping.document(db, parse_uuid(document_id), leg=p.side, deal_id=p.deal.id)
    if doc.kind in await _withheld(db, p):
        raise NotFound("Document not found.")
    note_download("shipping_document", doc.id)
    return file_response(data, filename=filename, cache_control="private, no-store")


@router.get("/{code}/timeline", response_model=TimelineOut, response_model_by_alias=True)
async def own_timeline(code: str, user: CurrentUser, db: DbSession) -> TimelineOut:
    """The deal from this party's side: steps, its own next step, vessel and ETA (CX-119)."""
    p = await chat.party(db, user, code)
    t = await timeline.build(db, p.deal, p.side)
    return TimelineOut(deal_code=t.deal_code, status=t.status, next_step=t.next_step, vessel=t.vessel, eta=t.eta,
                       bl_number=t.bl_numbers.get(p.side),
                       steps=[TimelineStepOut(status=s.status, label=s.label, state=s.state, reached_at=s.reached_at)
                              for s in t.steps])


@router.get("/{code}/acceptance", response_model=AcceptanceOut, response_model_by_alias=True)
async def own_acceptance(code: str, user: CurrentUser, db: DbSession) -> AcceptanceOut:
    """The buyer's: whether it can accept or claim, and when the claim window closes (CX-122)."""
    p = await chat.party(db, user, code)
    if p.side != "buyer":
        raise NotFound("Deal not found.")
    return await acceptance_out(db, p.deal)


@router.post("/{code}/accept", response_model=AcceptanceOut, response_model_by_alias=True)
async def accept_goods(code: str, user: CurrentUser, db: DbSession) -> AcceptanceOut:
    """Only the buyer's own signed-in user accepts the delivered goods."""
    deal = await acceptance.accept(db, user, code)
    await db.commit()
    return await acceptance_out(db, deal)


@router.post("/{code}/claims", response_model=AcceptanceOut, response_model_by_alias=True, status_code=201)
async def raise_claim(code: str, payload: ClaimIn, user: CurrentUser, db: DbSession) -> AcceptanceOut:
    """The buyer's claim, within the window; it holds every unpaid seller payout."""
    claim = await acceptance.raise_claim(db, user, code, payload.reason)
    await db.commit()
    return await acceptance_out(db, await db.get(Deal, claim.deal_id))
