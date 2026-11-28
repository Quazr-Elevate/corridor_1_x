"""/admin/… — logistics' side of execution: production (CX-115) and
inspection (CX-116), A-086."""
from __future__ import annotations

import json

from fastapi import APIRouter, File, Form, Response, UploadFile

from app.core.errors import BadRequest
from app.core.logging import note_download
from app.core.security import parse_uuid
from app.models.deal import Deal
from app.modules.admin import service as audit
from app.modules.admin.deps import CanManageExecution, CanTriageRfqs, CanViewExecution
from app.modules.auth.deps import DbSession
from app.modules.execution import inspection, production
from app.modules.execution.schemas import (
    DealCancellationIn,
    InspectionBookIn,
    InspectionConfirmIn,
    InspectionsOut,
    NoteIn,
    ProductionOut,
)
from app.modules.execution.views import inspections_out, production_out
from app.shared.files import file_response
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
