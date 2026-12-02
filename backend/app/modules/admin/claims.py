"""/admin/… — the claims ladder as the desk works it, the finance manager's
shortfall approval, and claim refunds as finance pays them (CX-124, A-088)."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, Response, UploadFile

from app.core.errors import NotFound
from app.core.logging import note_download
from app.core.security import parse_uuid
from app.models.deal import Deal
from app.models.execution import ChildClaim, DealClaim
from app.modules.admin import service as audit
from app.modules.admin.deps import (
    CanApproveClaimShortfall,
    CanApprovePayouts,
    CanManageClaims,
    CanRequestPayouts,
    CanViewExecution,
    CanViewFinance,
    CanWorkStatements,
)
from app.modules.auth.deps import DbSession
from app.modules.claims import ladder, refunds
from app.modules.claims.schemas import (
    AmountNoteIn,
    BankReferenceIn,
    ChildClaimIn,
    ClaimNoteIn,
    DeskClaimOut,
    RefundOut,
    ShortfallIn,
)
from app.modules.claims.views import desk_claim_out, refund_out
from app.modules.negotiation import service as deals
from app.shared.files import file_response
from app.shared.schemas import ItemList, item_list

router = APIRouter()


async def _claim(db, claim_id: str) -> tuple[DealClaim, Deal]:
    return await ladder.get(db, parse_uuid(claim_id))


def _record(db, admin, action: str, claim: DealClaim, deal: Deal, reason: str | None = None, **details) -> None:
    audit.record_action(db, admin=admin, action=action, target_type="deal_claim", target_id=claim.id, reason=reason,
                        details={"deal": deal.code, **details})


@router.get("/deals/{code}/claim", response_model=DeskClaimOut, response_model_by_alias=True)
async def deal_claim(code: str, _: CanViewExecution, db: DbSession) -> DeskClaimOut:
    """The deal's latest claim, its child claims, evidence and refund."""
    deal = await deals.deal_by_code(db, code)
    claims = await ladder.claims_of(db, deal.id)
    if not claims:
        raise NotFound("There's no claim on this deal.")
    return await desk_claim_out(db, claims[-1], deal)


async def _step(db, admin, claim_id: str, to: str, note: str) -> DeskClaimOut:
    claim, deal = await _claim(db, claim_id)
    ladder.move(claim, to, "desk")
    _record(db, admin, f"claim.{to}", claim, deal, reason=note)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/claims/{claim_id}/review", response_model=DeskClaimOut, response_model_by_alias=True)
async def review_claim(claim_id: str, payload: ClaimNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    return await _step(db, admin, claim_id, "review", payload.note)


@router.post("/claims/{claim_id}/survey", response_model=DeskClaimOut, response_model_by_alias=True)
async def send_to_survey(claim_id: str, payload: ClaimNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    """A surveyor is appointed; add the report as evidence when it comes."""
    return await _step(db, admin, claim_id, "survey", payload.note)


@router.post("/claims/{claim_id}/escalate", response_model=DeskClaimOut, response_model_by_alias=True)
async def escalate_claim(claim_id: str, payload: ClaimNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    """To arbitration; the award is recorded when it comes."""
    return await _step(db, admin, claim_id, "escalated", payload.note)


@router.post("/claims/{claim_id}/offer", response_model=DeskClaimOut, response_model_by_alias=True)
async def offer_claim(claim_id: str, payload: AmountNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    """What Corridor One X offers the buyer; no more than the child claims will recover without approval."""
    claim, deal = await _claim(db, claim_id)
    await ladder.make_offer(db, claim, payload.amount_minor, payload.note)
    _record(db, admin, "claim.offer", claim, deal, reason=payload.note, amount_minor=payload.amount_minor)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/claims/{claim_id}/award", response_model=DeskClaimOut, response_model_by_alias=True)
async def record_award(claim_id: str, payload: AmountNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    """The arbitration award on an escalated claim settles it."""
    claim, deal = await _claim(db, claim_id)
    settled = await ladder.record_award(db, admin.id, claim, deal, payload.amount_minor, payload.note)
    _record(db, admin, "claim.settled", claim, deal, reason=payload.note, amount_minor=payload.amount_minor,
            unrecovered_minor=settled.unrecovered_minor)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/claims/{claim_id}/children", response_model=DeskClaimOut, response_model_by_alias=True,
             status_code=201)
async def add_child_claim(claim_id: str, payload: ChildClaimIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    """What Corridor One X will recover, from the seller or the insurer."""
    claim, deal = await _claim(db, claim_id)
    child = await ladder.add_child(db, admin.id, claim, payload.against, payload.recoverable_minor, payload.currency,
                                   payload.note)
    _record(db, admin, "claim.child_added", claim, deal, against=child.against,
            recoverable_minor=child.recoverable_minor, currency=child.currency)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


async def _child(db, child_id: str) -> tuple[ChildClaim, DealClaim, Deal]:
    child = await db.get(ChildClaim, parse_uuid(child_id), with_for_update=True)
    if child is None:
        raise NotFound("Child claim not found.")
    claim, deal = await ladder.get(db, child.claim_id)
    return child, claim, deal


@router.post("/child-claims/{child_id}/reject", response_model=DeskClaimOut, response_model_by_alias=True)
async def drop_child_claim(child_id: str, payload: ClaimNoteIn, admin: CanManageClaims, db: DbSession) -> DeskClaimOut:
    child, claim, deal = await _child(db, child_id)
    ladder.reject_child(child, payload.note)
    _record(db, admin, "claim.child_dropped", claim, deal, reason=payload.note, child=str(child.id))
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/child-claims/{child_id}/recovered", response_model=DeskClaimOut, response_model_by_alias=True)
async def insurer_paid(child_id: str, payload: BankReferenceIn, admin: CanWorkStatements, db: DbSession) -> DeskClaimOut:
    """The insurer's payment arrived; posts it with the bank's reference."""
    child, claim, deal = await _child(db, child_id)
    await ladder.record_insurer_recovery(db, admin.id, child, payload.bank_reference)
    _record(db, admin, "claim.insurer_paid", claim, deal, child=str(child.id), bank_reference=payload.bank_reference)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/claims/{claim_id}/shortfall", response_model=DeskClaimOut, response_model_by_alias=True)
async def approve_shortfall(claim_id: str, payload: ShortfallIn, admin: CanApproveClaimShortfall,
                            db: DbSession) -> DeskClaimOut:
    """Let the claim settle up to this amount even where less will be recovered; the gap is Corridor One X's."""
    claim, deal = await _claim(db, claim_id)
    ladder.approve_shortfall(admin.id, claim, payload.limit_minor, payload.reason)
    _record(db, admin, "claim.shortfall_approved", claim, deal, reason=payload.reason, limit_minor=payload.limit_minor)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.post("/claims/{claim_id}/evidence", response_model=DeskClaimOut, response_model_by_alias=True,
             status_code=201)
async def add_evidence(claim_id: str, admin: CanManageClaims, db: DbSession, kind: str = Form(..., max_length=10),
                       file: UploadFile = File(...)) -> DeskClaimOut:
    """The survey report or anything else the desk has; the buyer doesn't see these."""
    claim, deal = await _claim(db, claim_id)
    content = await file.read(ladder.MAX_EVIDENCE_BYTES + 1)
    item = await ladder.add_evidence(db, claim, kind, file.filename, content, admin_id=admin.id)
    _record(db, admin, "claim.evidence_added", claim, deal, kind=item.kind)
    await db.commit()
    return await desk_claim_out(db, claim, deal)


@router.get("/claims/{claim_id}/evidence/{evidence_id}")
async def evidence_file(claim_id: str, evidence_id: str, _: CanViewExecution, db: DbSession) -> Response:
    item, data = await ladder.evidence_file(db, parse_uuid(claim_id), parse_uuid(evidence_id))
    note_download("claim_evidence", item.id)
    return file_response(data, filename=item.filename, cache_control="private, no-store")


# ── Refunds ──────────────────────────────────────────────────────────


@router.post("/claims/{claim_id}/refund", response_model=RefundOut, response_model_by_alias=True, status_code=201)
async def request_refund(claim_id: str, admin: CanRequestPayouts, db: DbSession) -> RefundOut:
    """Finance asks to pay the settled amount to the buyer's verified account."""
    claim, _ = await _claim(db, claim_id)
    refund, deal = await refunds.request(db, admin.id, claim)
    audit.record_action(db, admin=admin, action="refund.requested", target_type="claim_refund", target_id=refund.id,
                        details={"deal": deal.code, "amount_minor": refund.amount_minor, "currency": refund.currency})
    await db.commit()
    return await refund_out(db, refund, deal)


@router.get("/refunds", response_model=ItemList[RefundOut], response_model_by_alias=True)
async def refund_queue(_: CanViewFinance, db: DbSession) -> ItemList[RefundOut]:
    """Refunds waiting for approval or to be recorded as paid, oldest first."""
    return item_list([await refund_out(db, r, d) for r, d in await refunds.queue(db)])


@router.post("/refunds/{refund_id}/approve", response_model=RefundOut, response_model_by_alias=True)
async def approve_refund(refund_id: str, payload: ClaimNoteIn, admin: CanApprovePayouts, db: DbSession) -> RefundOut:
    """One of two approvals, never the maker's; the second re-runs the checks."""
    refund, deal = await refunds.approve(db, admin.id, parse_uuid(refund_id), payload.note)
    audit.record_action(db, admin=admin, action="refund.approved", target_type="claim_refund", target_id=refund.id,
                        reason=payload.note, details={"deal": deal.code, "status": refund.status})
    await db.commit()
    return await refund_out(db, refund, deal)


@router.post("/refunds/{refund_id}/reject", response_model=RefundOut, response_model_by_alias=True)
async def reject_refund(refund_id: str, payload: ClaimNoteIn, admin: CanApprovePayouts, db: DbSession) -> RefundOut:
    refund, deal = await refunds.reject(db, parse_uuid(refund_id), payload.note)
    audit.record_action(db, admin=admin, action="refund.rejected", target_type="claim_refund", target_id=refund.id,
                        reason=payload.note, details={"deal": deal.code})
    await db.commit()
    return await refund_out(db, refund, deal)


@router.post("/refunds/{refund_id}/paid", response_model=RefundOut, response_model_by_alias=True)
async def record_refund_paid(refund_id: str, payload: BankReferenceIn, admin: CanRequestPayouts,
                             db: DbSession) -> RefundOut:
    """The bank's reference for the transfer: posts the ledger."""
    refund, deal = await refunds.record_paid(db, admin.id, parse_uuid(refund_id), payload.bank_reference)
    audit.record_action(db, admin=admin, action="refund.paid", target_type="claim_refund", target_id=refund.id,
                        details={"deal": deal.code, "bank_reference": refund.bank_reference})
    await db.commit()
    return await refund_out(db, refund, deal)
