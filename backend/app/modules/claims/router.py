"""/deals/{code}/claim… — the buyer's claim on its own deal (CX-124, A-088).
Only the buyer's side reaches these; the seller and strangers get 404."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, Response, UploadFile

from app.core.errors import NotFound
from app.core.logging import note_download
from app.core.security import parse_uuid
from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.claims import ladder
from app.modules.claims.schemas import BuyerClaimOut, ClaimIn, ClaimNoteIn
from app.modules.claims.views import buyer_claim_out
from app.shared.files import file_response

router = APIRouter(prefix="/deals", tags=["deals"])


@router.post("/{code}/claims", response_model=BuyerClaimOut, response_model_by_alias=True, status_code=201)
async def raise_claim(code: str, payload: ClaimIn, user: CurrentUser, db: DbSession) -> BuyerClaimOut:
    """Within the claim window: what is wrong and how much it is worth. Every unpaid seller payout waits for it."""
    claim = await ladder.raise_claim(db, user, code, payload.reason, payload.amount_minor)
    await db.commit()
    claim, deal = await ladder.buyer_claim(db, user, code)
    return await buyer_claim_out(db, claim, deal)


@router.get("/{code}/claim", response_model=BuyerClaimOut, response_model_by_alias=True)
async def own_claim(code: str, user: CurrentUser, db: DbSession) -> BuyerClaimOut:
    """The buyer's latest claim on this deal."""
    claim, deal = await ladder.buyer_claim(db, user, code)
    return await buyer_claim_out(db, claim, deal)


@router.post("/{code}/claim/evidence", response_model=BuyerClaimOut, response_model_by_alias=True, status_code=201)
async def add_evidence(code: str, user: CurrentUser, db: DbSession, kind: str = Form(..., max_length=10),
                       file: UploadFile = File(...)) -> BuyerClaimOut:
    """A photo, a survey report or another file: PDF, JPG, PNG or WEBP, up to 10 MB."""
    claim, deal = await ladder.buyer_claim(db, user, code)
    content = await file.read(ladder.MAX_EVIDENCE_BYTES + 1)
    await ladder.add_evidence(db, claim, kind, file.filename, content, user_id=user.id)
    await db.commit()
    return await buyer_claim_out(db, claim, deal)


@router.get("/{code}/claim/evidence/{evidence_id}")
async def evidence_file(code: str, evidence_id: str, user: CurrentUser, db: DbSession) -> Response:
    """A file the buyer uploaded; what the desk adds isn't served here."""
    claim, _ = await ladder.buyer_claim(db, user, code)
    item, data = await ladder.evidence_file(db, claim.id, parse_uuid(evidence_id))
    if item.uploaded_by_user_id is None:
        raise NotFound("File not found.")
    note_download("claim_evidence", item.id)
    return file_response(data, filename=item.filename, cache_control="private, no-store")


@router.post("/{code}/claim/accept-offer", response_model=BuyerClaimOut, response_model_by_alias=True)
async def accept_offer(code: str, user: CurrentUser, db: DbSession) -> BuyerClaimOut:
    """The claim settles at the offer; the goods count as accepted and finance refunds the amount."""
    settled = await ladder.accept_offer(db, user, code)
    await db.commit()
    return await buyer_claim_out(db, settled.claim, settled.deal)


@router.post("/{code}/claim/reject-offer", response_model=BuyerClaimOut, response_model_by_alias=True)
async def reject_offer(code: str, payload: ClaimNoteIn, user: CurrentUser, db: DbSession) -> BuyerClaimOut:
    """Back to review, with why the offer isn't enough."""
    await ladder.reject_offer(db, user, code, payload.note)
    await db.commit()
    claim, deal = await ladder.buyer_claim(db, user, code)
    return await buyer_claim_out(db, claim, deal)


@router.post("/{code}/claim/withdraw", response_model=BuyerClaimOut, response_model_by_alias=True)
async def withdraw(code: str, user: CurrentUser, db: DbSession) -> BuyerClaimOut:
    """Drop the claim: the goods count as accepted."""
    await ladder.withdraw(db, user, code)
    await db.commit()
    claim, deal = await ladder.buyer_claim(db, user, code)
    return await buyer_claim_out(db, claim, deal)
