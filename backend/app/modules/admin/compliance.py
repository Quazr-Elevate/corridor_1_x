"""/admin/… — the pair watch and approach reports (CX-127) and the
compliance calendar (CX-128); A-088."""
from __future__ import annotations

from fastapi import APIRouter, Query, Response

from app.core.security import parse_uuid
from app.core.time import ensure_aware, utcnow
from app.models.business import Business
from app.models.compliance import GENERATED_KINDS, ApproachReport, Obligation
from app.models.deal import Deal
from app.modules.admin import service as audit
from app.modules.admin.deps import (
    CanDecideCircumvention,
    CanManageCalendar,
    CanReviewKyb,
    CanTriageRfqs,
    CanViewDashboard,
)
from app.modules.auth.deps import DbSession
from app.modules.circumvention import service as circumvention
from app.modules.circumvention.schemas import (
    DecisionIn,
    DeskReportOut,
    FlagOut,
    LiftIn,
    PairWatchOut,
    WatchResolveIn,
)
from app.modules.masking import service as masking
from app.modules.obligations import service as obligations
from app.modules.obligations.schemas import DocumentExpiryIn, ObligationIn, ObligationNoteIn, ObligationOut
from app.shared.schemas import ItemList, item_list

router = APIRouter()


# ── Pair watch and approach reports (CX-127) ────────────────────────


@router.get("/pair-watch", response_model=ItemList[PairWatchOut], response_model_by_alias=True)
async def pair_watch(_: CanTriageRfqs, db: DbSession) -> ItemList[PairWatchOut]:
    """Pairs who traded here and have gone quiet past the reorder cycle, longest quiet first."""
    now = utcnow()
    return item_list([
        PairWatchOut(id=str(w.id), buyer_code=b, seller_code=s, deals_closed=w.deals_closed,
                     last_closed_at=w.last_closed_at, quiet_days=(now - ensure_aware(w.last_closed_at)).days,
                     flagged_at=w.flagged_at)
        for w, b, s in await circumvention.open_watches(db)
    ])


@router.post("/pair-watch/{watch_id}/resolve", response_model=PairWatchOut, response_model_by_alias=True)
async def resolve_watch(watch_id: str, payload: WatchResolveIn, admin: CanTriageRfqs, db: DbSession) -> PairWatchOut:
    """The desk contacted the pair, or decided there is nothing to do, and says why."""
    w = await circumvention.resolve_watch(db, admin.id, parse_uuid(watch_id), payload.outcome, payload.note)
    audit.record_action(db, admin=admin, action=f"pair_watch.{payload.outcome}", target_type="pair_watch",
                        target_id=w.id, reason=payload.note)
    await db.commit()
    return PairWatchOut(id=str(w.id), buyer_code=await circumvention.company_code(db, w.buyer_business_id),
                        seller_code=await circumvention.company_code(db, w.seller_business_id), deals_closed=w.deals_closed,
                        last_closed_at=w.last_closed_at, quiet_days=(utcnow() - ensure_aware(w.last_closed_at)).days,
                        flagged_at=w.flagged_at)


async def _report_out(db, r: ApproachReport, deal: Deal) -> DeskReportOut:
    reported = await db.get(Business, r.reported_business_id)
    return DeskReportOut(
        id=str(r.id), deal_code=deal.code, reporter_code=await circumvention.company_code(db, r.reporter_business_id),
        reported_code=reported.company_code, reported_flagged=reported.circumvention_flagged_at is not None,
        description=r.description, status=r.status, decision_note=r.decision_note, credited=r.credited,
        created_at=r.created_at, decided_at=r.decided_at,
    )


@router.get("/approach-reports", response_model=ItemList[DeskReportOut], response_model_by_alias=True)
async def approach_reports(_: CanTriageRfqs, db: DbSession,
                           status: str = Query("open", pattern="^(open|confirmed|rejected)$")) -> ItemList[DeskReportOut]:
    return item_list([await _report_out(db, r, d) for r, d in await circumvention.reports(db, status)])


@router.post("/approach-reports/{report_id}/confirm", response_model=DeskReportOut, response_model_by_alias=True)
async def confirm_report(report_id: str, payload: DecisionIn, admin: CanDecideCircumvention, db: DbSession) -> DeskReportOut:
    """Credit the reporter and flag the other company: its future deals need escrow or LC on its side."""
    r = await circumvention.confirm(db, admin.id, parse_uuid(report_id), payload.note)
    deal = await db.get(Deal, r.deal_id)
    audit.record_action(db, admin=admin, action="approach_report.confirmed", target_type="approach_report",
                        target_id=r.id, reason=payload.note, details={"deal": deal.code, "credited": r.credited})
    await db.commit()
    return await _report_out(db, r, deal)


@router.post("/approach-reports/{report_id}/reject", response_model=DeskReportOut, response_model_by_alias=True)
async def reject_report(report_id: str, payload: DecisionIn, admin: CanDecideCircumvention, db: DbSession) -> DeskReportOut:
    r = await circumvention.reject(db, admin.id, parse_uuid(report_id), payload.note)
    deal = await db.get(Deal, r.deal_id)
    audit.record_action(db, admin=admin, action="approach_report.rejected", target_type="approach_report",
                        target_id=r.id, reason=payload.note, details={"deal": deal.code})
    await db.commit()
    return await _report_out(db, r, deal)


@router.post("/companies/{company_code}/circumvention/lift", response_model=FlagOut, response_model_by_alias=True)
async def lift_flag(company_code: str, payload: LiftIn, admin: CanDecideCircumvention, db: DbSession) -> FlagOut:
    """Let the company trade on any terms again, saying why."""
    business = await masking.business_by_code(db, company_code)
    await circumvention.lift_flag(db, business)
    audit.record_action(db, admin=admin, action="circumvention.lifted", target_type="business", target_id=business.id,
                        reason=payload.reason, details={"company_code": business.company_code})
    await db.commit()
    return FlagOut(company_code=business.company_code, flagged_at=None, note=None)


# ── Compliance calendar (CX-128) ─────────────────────────────────────


def _ob(o: Obligation) -> ObligationOut:
    return ObligationOut(id=str(o.id), kind=o.kind, subject=o.subject, due_on=o.due_on, owner_role=o.owner_role,
                         recurrence=o.recurrence, status=o.status,
                         overdue=o.status == "open" and o.due_on < utcnow().date(),
                         generated=o.kind in GENERATED_KINDS, done_at=o.done_at, note=o.note)


@router.get("/obligations", response_model=ItemList[ObligationOut], response_model_by_alias=True)
async def obligation_list(_: CanViewDashboard, db: DbSession,
                          scope: str = Query("due", pattern="^(due|open|done)$")) -> ItemList[ObligationOut]:
    """``due``: overdue or due within 7 days (the Tower panel); ``open``: the whole calendar; ``done``: the last 100."""
    return item_list([_ob(o) for o in await obligations.listing(db, scope)])


@router.post("/obligations", response_model=ObligationOut, response_model_by_alias=True, status_code=201)
async def add_obligation(payload: ObligationIn, admin: CanManageCalendar, db: DbSession) -> ObligationOut:
    """A duty tracked by hand: a licence renewal, a bank report."""
    o = await obligations.add(db, admin.id, kind=payload.kind, subject=payload.subject, due_on=payload.due_on,
                              owner_role=payload.owner_role, recurrence=payload.recurrence)
    audit.record_action(db, admin=admin, action="obligation.added", target_type="obligation", target_id=o.id,
                        details={"kind": o.kind, "due_on": o.due_on.isoformat()})
    await db.commit()
    return _ob(o)


@router.post("/obligations/{obligation_id}/done", response_model=ObligationOut, response_model_by_alias=True)
async def complete_obligation(obligation_id: str, payload: ObligationNoteIn, admin: CanManageCalendar,
                              db: DbSession) -> ObligationOut:
    """Done, with how; a recurring one gets its next date."""
    o, following = await obligations.complete(db, admin.id, parse_uuid(obligation_id), payload.note)
    audit.record_action(db, admin=admin, action="obligation.done", target_type="obligation", target_id=o.id,
                        reason=payload.note, details={"next": following.due_on.isoformat() if following else None})
    await db.commit()
    return _ob(o)


@router.post("/obligations/{obligation_id}/cancel", response_model=ObligationOut, response_model_by_alias=True)
async def cancel_obligation(obligation_id: str, payload: ObligationNoteIn, admin: CanManageCalendar,
                            db: DbSession) -> ObligationOut:
    o = await obligations.cancel(db, parse_uuid(obligation_id), payload.note)
    audit.record_action(db, admin=admin, action="obligation.cancelled", target_type="obligation", target_id=o.id,
                        reason=payload.note)
    await db.commit()
    return _ob(o)


@router.post("/docs/{doc_id}/expiry", status_code=204, response_class=Response)
async def set_document_expiry(doc_id: str, payload: DocumentExpiryIn, admin: CanReviewKyb, db: DbSession) -> Response:
    """When a KYB document lapses; the calendar reminds the reviewers a week before."""
    doc = await obligations.set_document_expiry(db, parse_uuid(doc_id), payload.expires_on)
    audit.record_action(db, admin=admin, action="document.expiry_set", target_type="business_document",
                        target_id=doc.id, details={"expires_on": payload.expires_on.isoformat() if payload.expires_on else None})
    await db.commit()
    return Response(status_code=204)

