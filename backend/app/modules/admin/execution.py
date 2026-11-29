"""/admin/… — logistics' side of execution: production (CX-115) and
inspection (CX-116), shipment and documents (CX-117), bank pack (CX-118), timeline (CX-119); A-086. Document release (CX-120), A-087."""
from __future__ import annotations

import json

from fastapi import APIRouter, File, Form, Response, UploadFile
from sqlalchemy import select

from app.core.errors import BadRequest
from app.core.logging import note_download
from app.core.security import parse_uuid
from app.models.deal import Deal
from app.models.execution import DocumentRelease
from app.modules.admin import service as audit
from app.modules.admin.deps import (
    CanApproveReleasesFinance,
    CanApproveReleasesLogistics,
    CanManageExecution,
    CanRequestReleases,
    CanSettleDeals,
    CanTriageRfqs,
    CanViewExecution,
    CanViewFinance,
    CanViewReleases,
)
from app.modules.auth.deps import DbSession
from app.modules.execution import (
    acceptance,
    document_release,
    inspection,
    pack,
    production,
    shipping,
    timeline,
)
from app.modules.execution.schemas import (
    ArrivalIn,
    BankPackOut,
    DealCancellationIn,
    DeskAcceptanceOut,
    DeskTimelineOut,
    DocumentReleaseApprovalOut,
    DocumentReleaseOut,
    DocumentReleaseStateOut,
    InspectionBookIn,
    InspectionConfirmIn,
    InspectionsOut,
    NoteIn,
    PackDownloadIn,
    PackLegOut,
    ProductionOut,
    ReleaseDecisionIn,
    SettlementOut,
    ShipmentIn,
    ShipmentOut,
    TimelineStepOut,
)
from app.modules.execution.views import (
    desk_acceptance_out,
    inspections_out,
    production_out,
    shipment_out,
)
from app.modules.negotiation import service as deals
from app.ratelimit import RateLimitRule, get_limiter
from app.shared.files import file_response
from app.shared.schemas import ItemList, item_list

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


# ── Inspection (CX-116) ──────────────────────────────────────────────


@router.get("/deals/{code}/inspections", response_model=InspectionsOut, response_model_by_alias=True)
async def deal_inspections(code: str, _: CanViewExecution, db: DbSession) -> InspectionsOut:
    """Every attempt, the buyer's limits they're checked against, and whether the desk may cancel."""
    return await inspections_out(db, await deals.deal_by_code(db, code))


@router.post("/deals/{code}/inspections", response_model=InspectionsOut, response_model_by_alias=True, status_code=201)
async def book_inspection(code: str, payload: InspectionBookIn, admin: CanManageExecution, db: DbSession) -> InspectionsOut:
    """Book the contract's agency; a re-inspection records the seller's fee."""
    deal = await deals.deal_by_code(db, code)
    booked = await inspection.book(db, admin.id, deal, payload.scheduled_for, payload.reinspection_fee_minor,
                                   payload.reinspection_fee_currency)
    audit.record_action(db, admin=admin, action="inspection.booked", target_type="inspection", target_id=booked.id,
                        details={"deal": deal.code, "attempt": booked.attempt})
    await db.commit()
    return await inspections_out(db, deal)


@router.post("/inspections/{inspection_id}/result", response_model=InspectionsOut, response_model_by_alias=True)
async def inspection_result(
    inspection_id: str, admin: CanManageExecution, db: DbSession,
    values: str = Form(..., max_length=4000), file: UploadFile = File(...),
) -> InspectionsOut:
    """The certificate and its values (``values``: a JSON object of
    specification id → value). Pass or fail is the server's call."""
    try:
        parsed = json.loads(values)
    except ValueError:
        raise BadRequest("Send the values as a JSON object of specification → value.") from None
    if not isinstance(parsed, dict) or len(parsed) > 50 or not all(
        isinstance(k, str) and isinstance(v, (str, int, float)) and len(str(v)) <= 100 for k, v in parsed.items()
    ):
        raise BadRequest("Send the values as a JSON object of specification → value.")
    content = await file.read(inspection.MAX_CERTIFICATE_BYTES + 1)
    result = await inspection.record_result(db, parse_uuid(inspection_id), {k: str(v) for k, v in parsed.items()},
                                            file.filename, content)
    deal = await db.get(Deal, result.deal_id)
    audit.record_action(db, admin=admin, action=f"inspection.{result.status}", target_type="inspection",
                        target_id=result.id, details={"deal": deal.code, "attempt": result.attempt})
    await db.commit()
    return await inspections_out(db, deal)


@router.post("/inspections/{inspection_id}/confirm", response_model=InspectionsOut, response_model_by_alias=True)
async def confirm_inspection(inspection_id: str, payload: InspectionConfirmIn, admin: CanManageExecution,
                             db: DbSession) -> InspectionsOut:
    """Make a pass final: containers, seals and the retained sample's seal. The deal moves to INSPECTED."""
    confirmed, deal = await inspection.confirm(db, admin.id, parse_uuid(inspection_id), payload.container_nos,
                                               payload.seal_nos, payload.retained_seal_no)
    audit.record_action(db, admin=admin, action="inspection.confirmed", target_type="inspection",
                        target_id=confirmed.id, details={"deal": deal.code, "containers": len(confirmed.container_nos)})
    await db.commit()
    return await inspections_out(db, deal)


@router.get("/inspections/{inspection_id}/certificate")
async def inspection_certificate(inspection_id: str, _: CanViewExecution, db: DbSession) -> Response:
    found, data = await inspection.certificate(db, parse_uuid(inspection_id))
    note_download("inspection_certificate", found.id)
    return file_response(data, filename=found.certificate_filename, cache_control="private, no-store")


@router.post("/deals/{code}/cancel-after-inspection", response_model=InspectionsOut, response_model_by_alias=True)
async def cancel_after_inspection(code: str, payload: DealCancellationIn, admin: CanTriageRfqs, db: DbSession) -> InspectionsOut:
    """The desk ends a deal whose goods failed inspection twice."""
    deal = await deals.deal_by_code(db, code)
    await inspection.cancel_after_failures(db, admin.id, deal, payload.reason)
    audit.record_action(db, admin=admin, action="deal.cancelled_after_inspection", target_type="deal",
                        target_id=deal.id, reason=payload.reason)
    await db.commit()
    return await inspections_out(db, deal)


# ── Shipment and documents (CX-117) ──────────────────────────────────

#: What logistics may enter for an uploaded document, by kind.
UPLOAD_FIELDS = {
    "bill_of_lading": {"number", "shipper", "consignee", "notify_party", "vessel", "on_board_date", "container_nos",
                       "seal_nos"},
    "insurance": {"number", "insurer", "insured_amount_minor", "currency"},
}


@router.get("/deals/{code}/shipment", response_model=ShipmentOut, response_model_by_alias=True)
async def deal_shipment(code: str, _: CanViewExecution, db: DbSession) -> ShipmentOut:
    """The booking and every document of both legs, with the validator's checks."""
    return await shipment_out(db, await deals.deal_by_code(db, code))


@router.put("/deals/{code}/shipment", response_model=ShipmentOut, response_model_by_alias=True)
async def book_shipment(code: str, payload: ShipmentIn, admin: CanManageExecution, db: DbSession) -> ShipmentOut:
    """Record or correct the booking; it is always in Corridor One X's name."""
    deal = await deals.deal_by_code(db, code)
    shipment = await shipping.book(db, admin.id, deal, payload.model_dump())
    audit.record_action(db, admin=admin, action="shipment.booked", target_type="shipment", target_id=shipment.id,
                        details={"deal": deal.code, "vessel": shipment.vessel})
    await db.commit()
    return await shipment_out(db, deal)


@router.post("/deals/{code}/shipping-documents/generate", response_model=ShipmentOut, response_model_by_alias=True)
async def generate_documents(code: str, admin: CanManageExecution, db: DbSession) -> ShipmentOut:
    """Each leg's commercial invoice and packing list, from one source."""
    deal = await deals.deal_by_code(db, code)
    docs = await shipping.generate(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="shipping_documents.generated", target_type="deal", target_id=deal.id,
                        details={"numbers": [d.number for d in docs]})
    await db.commit()
    return await shipment_out(db, deal)


@router.post("/deals/{code}/shipping-documents", response_model=ShipmentOut, response_model_by_alias=True,
             status_code=201)
async def upload_document(
    code: str, admin: CanManageExecution, db: DbSession,
    kind: str = Form(..., max_length=20), leg: str = Form(..., max_length=6),
    fields: str = Form(..., max_length=4000), file: UploadFile = File(...),
) -> ShipmentOut:
    """A B/L or insurance certificate and what it says (``fields``: JSON).
    It is checked on the way in; a failed check is stored and blocks shipment."""
    if leg not in ("buyer", "seller"):
        raise BadRequest("Choose the buyer's or the seller's leg.")
    allowed = UPLOAD_FIELDS.get(kind)
    if allowed is None:
        raise BadRequest("Upload a bill of lading or an insurance certificate.")
    try:
        parsed = json.loads(fields)
    except ValueError:
        raise BadRequest("Send the document's details as a JSON object.") from None
    if not isinstance(parsed, dict) or set(parsed) - allowed:
        raise BadRequest("Only these details can be entered: " + ", ".join(sorted(allowed)) + ".")
    if len(json.dumps(parsed)) > 4000:
        raise BadRequest("The details are too long.")
    deal = await deals.deal_by_code(db, code)
    content = await file.read(shipping.MAX_FILE_BYTES + 1)
    doc = await shipping.upload(db, admin.id, deal, kind, leg, parsed, file.filename, content)
    audit.record_action(db, admin=admin, action="shipping_document.uploaded", target_type="shipping_document",
                        target_id=doc.id, details={"deal": deal.code, "kind": kind, "leg": leg, "passed": doc.passed})
    await db.commit()
    return await shipment_out(db, deal)


@router.get("/shipping-documents/{document_id}/file")
async def shipping_document_file(document_id: str, _: CanViewExecution, db: DbSession) -> Response:
    doc, data, filename = await shipping.document(db, parse_uuid(document_id))
    note_download("shipping_document", doc.id)
    return file_response(data, filename=filename, cache_control="private, no-store")


@router.post("/deals/{code}/shipped", response_model=ShipmentOut, response_model_by_alias=True)
async def mark_shipped(code: str, admin: CanManageExecution, db: DbSession) -> ShipmentOut:
    """INSPECTED → SHIPPED, once every document is in and passes."""
    deal = await deals.deal_by_code(db, code)
    shipment = await shipping.mark_shipped(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="deal.shipped", target_type="shipment", target_id=shipment.id,
                        details={"deal": deal.code})
    await db.commit()
    return await shipment_out(db, deal)


# ── Bank document pack (CX-118) and the desk's timeline (CX-119) ─────

#: Packs downloaded per admin: enough for a day's presentations, not a scrape.
PACK_DOWNLOADS = RateLimitRule("admin.bank_pack:admin", limit=30, window_sec=60 * 60)


@router.get("/deals/{code}/bank-pack", response_model=BankPackOut, response_model_by_alias=True)
async def bank_pack_status(code: str, _: CanViewFinance, db: DbSession) -> BankPackOut:
    """Whether each leg's documents are all in and passing."""
    deal = await deals.deal_by_code(db, code)
    legs = [await pack.status(db, deal, leg) for leg in ("buyer", "seller")]
    return BankPackOut(deal_code=deal.code, legs=[PackLegOut(leg=s.leg, complete=s.complete, missing=s.missing,
                                                             failing=s.failing) for s in legs])


@router.post("/deals/{code}/bank-pack/{leg}")
async def bank_pack_download(code: str, leg: str, payload: PackDownloadIn, admin: CanViewFinance, db: DbSession) -> Response:
    """A leg's pack as a zip, for the AD bank (audited; POST keeps the reason out of URLs)."""
    if leg not in ("buyer", "seller"):
        raise BadRequest("Choose the buyer's or the seller's leg.")
    await get_limiter().check(PACK_DOWNLOADS, str(admin.id))
    deal = await deals.deal_by_code(db, code)
    data = await pack.build(db, deal, leg)
    audit.record_action(db, admin=admin, action="bank_pack.downloaded", target_type="deal", target_id=deal.id,
                        reason=payload.reason, details={"leg": leg})
    await db.commit()
    note_download("bank_pack", deal.id)
    return Response(content=data, media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="{deal.code}-{leg}-pack.zip"',
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })


@router.get("/deals/{code}/timeline", response_model=DeskTimelineOut, response_model_by_alias=True)
async def desk_timeline(code: str, _: CanViewExecution, db: DbSession) -> DeskTimelineOut:
    """Both legs: the next internal step and both B/L numbers."""
    t = await timeline.build(db, await deals.deal_by_code(db, code), "desk")
    return DeskTimelineOut(deal_code=t.deal_code, status=t.status, next_step=t.next_step, vessel=t.vessel, eta=t.eta,
                           bl_numbers=t.bl_numbers,
                           steps=[TimelineStepOut(status=s.status, label=s.label, state=s.state, reached_at=s.reached_at)
                                  for s in t.steps])


# ── Document release (CX-120) ────────────────────────────────────────


async def _release_out(db, release, deal) -> DocumentReleaseOut:
    return DocumentReleaseOut(
        id=str(release.id), deal_code=deal.code, deal_status=deal.status, status=release.status,
        requested_by=str(release.requested_by) if release.requested_by else None, requested_at=release.requested_at,
        sent_at=release.sent_at, rejected_reason=release.rejected_reason,
        approvals=[DocumentReleaseApprovalOut(side=a.side, admin_id=str(a.admin_id), note=a.note, created_at=a.created_at)
                   for a in await document_release.approvals_of(db, release.id)],
    )


async def _release_state(db, deal) -> DocumentReleaseStateOut:
    live = await document_release.current(db, deal.id)
    return DocumentReleaseStateOut(
        deal_code=deal.code, deal_status=deal.status,
        unpaid=[f"{m.kind.replace('_', ' ')} ({m.currency} {m.amount_minor / 100:,.2f})"
                for m in await document_release.unpaid(db, deal.id)],
        release=await _release_out(db, live, deal) if live else None,
    )


@router.get("/deals/{code}/document-release", response_model=DocumentReleaseStateOut, response_model_by_alias=True)
async def document_release_state(code: str, _: CanViewReleases, db: DbSession) -> DocumentReleaseStateOut:
    return await _release_state(db, await deals.deal_by_code(db, code))


@router.post("/deals/{code}/document-release", response_model=DocumentReleaseStateOut, response_model_by_alias=True,
             status_code=201)
async def request_document_release(code: str, admin: CanRequestReleases, db: DbSession) -> DocumentReleaseStateOut:
    """Finance asks to release the buyer's documents; refused on uncleared funds."""
    deal = await deals.deal_by_code(db, code)
    release = await document_release.request(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="documents.release_requested", target_type="document_release",
                        target_id=release.id, details={"deal": deal.code})
    await db.commit()
    return await _release_state(db, deal)


@router.get("/document-releases", response_model=ItemList[DocumentReleaseOut], response_model_by_alias=True)
async def waiting_document_releases(_: CanViewReleases, db: DbSession) -> ItemList[DocumentReleaseOut]:
    rows = await db.execute(select(DocumentRelease, Deal).join(Deal, Deal.id == DocumentRelease.deal_id)
                            .where(DocumentRelease.status == "requested").order_by(DocumentRelease.requested_at))
    return item_list([await _release_out(db, r, d) for r, d in rows.all()])


async def _decide_release(db, admin, release_id: str, side: str, payload: ReleaseDecisionIn) -> DocumentReleaseOut:
    d = await document_release.decide(db, admin.id, parse_uuid(release_id), side=side,
                                      approve=payload.decision == "approve", note=payload.note)
    action = "documents.released" if d.sent else (
        f"documents.release_approved_{side}" if payload.decision == "approve" else "documents.release_rejected")
    audit.record_action(db, admin=admin, action=action, target_type="document_release", target_id=d.release.id,
                        reason=payload.note, details={"deal": d.deal.code, "side": side})
    await db.commit()
    return await _release_out(db, d.release, d.deal)


@router.post("/document-releases/{release_id}/finance-decision", response_model=DocumentReleaseOut,
             response_model_by_alias=True)
async def document_release_finance(release_id: str, payload: ReleaseDecisionIn, admin: CanApproveReleasesFinance,
                                   db: DbSession) -> DocumentReleaseOut:
    return await _decide_release(db, admin, release_id, "finance", payload)


@router.post("/document-releases/{release_id}/logistics-decision", response_model=DocumentReleaseOut,
             response_model_by_alias=True)
async def document_release_logistics(release_id: str, payload: ReleaseDecisionIn, admin: CanApproveReleasesLogistics,
                                     db: DbSession) -> DocumentReleaseOut:
    return await _decide_release(db, admin, release_id, "logistics", payload)



# ── Arrival, delivery, claims and settlement (CX-122) ───────────────


@router.get("/deals/{code}/acceptance", response_model=DeskAcceptanceOut, response_model_by_alias=True)
async def deal_acceptance(code: str, _: CanViewExecution, db: DbSession) -> DeskAcceptanceOut:
    """Arrival, delivery, the claim window, claims, and what stops settlement."""
    return await desk_acceptance_out(db, await deals.deal_by_code(db, code))


@router.post("/deals/{code}/arrived", response_model=DeskAcceptanceOut, response_model_by_alias=True)
async def record_arrival(code: str, payload: ArrivalIn, admin: CanManageExecution, db: DbSession) -> DeskAcceptanceOut:
    """Discharged at destination; the buyer's claim window starts (SHIPPED → ARRIVED)."""
    deal = await deals.deal_by_code(db, code)
    shipment = await acceptance.record_arrival(db, admin.id, deal, payload.arrived_at)
    audit.record_action(db, admin=admin, action="deal.arrived", target_type="shipment", target_id=shipment.id,
                        details={"deal": deal.code})
    await db.commit()
    return await desk_acceptance_out(db, deal)


@router.post("/deals/{code}/delivered", response_model=DeskAcceptanceOut, response_model_by_alias=True)
async def record_delivery(code: str, admin: CanManageExecution, db: DbSession) -> DeskAcceptanceOut:
    deal = await deals.deal_by_code(db, code)
    shipment = await acceptance.record_delivery(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="deal.delivered", target_type="shipment", target_id=shipment.id,
                        details={"deal": deal.code})
    await db.commit()
    return await desk_acceptance_out(db, deal)


@router.post("/deals/{code}/claims/settle", response_model=DeskAcceptanceOut, response_model_by_alias=True)
async def settle_claim(code: str, payload: NoteIn, admin: CanTriageRfqs, db: DbSession) -> DeskAcceptanceOut:
    """The desk closes the buyer's claim with how it was resolved (DISPUTED → ACCEPTED)."""
    deal = await deals.deal_by_code(db, code)
    claim = await acceptance.settle_claim(db, admin.id, deal, payload.note)
    audit.record_action(db, admin=admin, action="claim.settled", target_type="deal_claim", target_id=claim.id,
                        reason=payload.note, details={"deal": deal.code})
    await db.commit()
    return await desk_acceptance_out(db, deal)


@router.post("/deals/{code}/settle", response_model=SettlementOut, response_model_by_alias=True)
async def settle_deal(code: str, admin: CanSettleDeals, db: DbSession) -> SettlementOut:
    """ACCEPTED → SETTLED when the books net; otherwise the deal stays and finance is alerted."""
    deal = await deals.deal_by_code(db, code)
    result = await acceptance.settle(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="deal.settled" if result.settled else "deal.settlement_blocked",
                        target_type="deal", target_id=deal.id, details={"problems": result.problems})
    await db.commit()
    return SettlementOut(deal_code=deal.code, status=deal.status, settled=result.settled, problems=result.problems)


@router.post("/deals/{code}/close", response_model=SettlementOut, response_model_by_alias=True)
async def close_deal(code: str, admin: CanSettleDeals, db: DbSession) -> SettlementOut:
    deal = await deals.deal_by_code(db, code)
    acceptance.close(db, admin.id, deal)
    audit.record_action(db, admin=admin, action="deal.closed", target_type="deal", target_id=deal.id)
    await db.commit()
    return SettlementOut(deal_code=deal.code, status=deal.status, settled=True, problems=[])
