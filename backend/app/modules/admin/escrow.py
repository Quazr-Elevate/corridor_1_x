"""/admin/… — escrow releases, merchanting clocks and finance alerts
(CX-113, CX-114, A-084)."""
from __future__ import annotations

from fastapi import APIRouter

from app.core.errors import NotFound
from app.core.security import parse_uuid
from app.core.time import utcnow
from app.models.escrow import EscrowRelease
from app.modules.admin import service as audit
from app.modules.admin.deps import (
    CanAcknowledgeAlerts,
    CanApproveReleasesFinance,
    CanApproveReleasesLogistics,
    CanRequestReleases,
    CanViewFinance,
    CanViewReleases,
)
from app.modules.auth.deps import DbSession
from app.modules.escrow import clocks, releases
from app.modules.escrow.schemas import (
    AlertOut,
    ApprovalOut,
    ClockOut,
    ClocksOverviewOut,
    EscrowOut,
    ReleaseDecisionIn,
    ReleaseOut,
    ReleaseRequestIn,
)
from app.modules.negotiation import service as deals
from app.shared.schemas import ItemList, item_list

router = APIRouter()


async def _release_out(db, r: EscrowRelease, deal) -> ReleaseOut:
    return ReleaseOut(
        id=str(r.id), deal_code=deal.code, deal_status=deal.status, stage=r.stage, amount_minor=r.amount_minor,
        currency=r.currency, status=r.status, requested_by=str(r.requested_by) if r.requested_by else None,
        requested_at=r.requested_at, released_at=r.released_at, rejected_reason=r.rejected_reason,
        approvals=[ApprovalOut(side=a.side, admin_id=str(a.admin_id), note=a.note, created_at=a.created_at)
                   for a in await releases.approvals_of(db, r.id)],
    )


@router.get("/deals/{code}/escrow", response_model=EscrowOut, response_model_by_alias=True)
async def deal_escrow(code: str, _: CanViewReleases, db: DbSession) -> EscrowOut:
    """The deposit, what each stage would release, and every request so far."""
    deal = await deals.deal_by_code(db, code)
    funding = await releases.funding_of(db, deal.id)
    if funding is None:
        raise NotFound("This deal isn't on escrow terms.")
    return EscrowOut(
        deal_code=deal.code, deposit_minor=funding.amount_minor, currency=funding.currency,
        deposit_status=funding.status, stage_amounts=list(await releases.stage_amounts(db, funding.amount_minor)),
        releases=[await _release_out(db, r, deal) for r in await releases.of_deal(db, deal.id)],
    )


@router.post("/deals/{code}/escrow-releases", response_model=ReleaseOut, response_model_by_alias=True, status_code=201)
async def request_release(code: str, payload: ReleaseRequestIn, admin: CanRequestReleases, db: DbSession) -> ReleaseOut:
    """Finance asks for a stage to be released; two others approve it."""
    deal = await deals.deal_by_code(db, code)
    release = await releases.request(db, admin.id, deal, payload.stage)
    audit.record_action(db, admin=admin, action="escrow.release_requested", target_type="escrow_release",
                        target_id=release.id, details={"deal": deal.code, "stage": release.stage,
                                                       "amount_minor": release.amount_minor})
    await db.commit()
    return await _release_out(db, release, deal)


@router.get("/escrow-releases", response_model=ItemList[ReleaseOut], response_model_by_alias=True)
async def waiting_releases(_: CanViewReleases, db: DbSession) -> ItemList[ReleaseOut]:
    """Releases waiting for an approval, oldest first."""
    return item_list([await _release_out(db, r, d) for r, d in await releases.waiting(db)])


async def _decide(db, admin, release_id: str, side: str, payload: ReleaseDecisionIn) -> ReleaseOut:
    decision = await releases.decide(db, admin.id, parse_uuid(release_id), side=side,
                                     approve=payload.decision == "approve", note=payload.note)
    r = decision.release
    action = "escrow.released" if decision.released else (
        f"escrow.approved_{side}" if payload.decision == "approve" else "escrow.release_rejected")
    audit.record_action(db, admin=admin, action=action, target_type="escrow_release", target_id=r.id,
                        reason=payload.note, details={"deal": decision.deal.code, "stage": r.stage, "side": side})
    await db.commit()
    return await _release_out(db, r, decision.deal)


@router.post("/escrow-releases/{release_id}/finance-decision", response_model=ReleaseOut, response_model_by_alias=True)
async def finance_decision(release_id: str, payload: ReleaseDecisionIn, admin: CanApproveReleasesFinance,
                           db: DbSession) -> ReleaseOut:
    """The finance manager's approval or refusal."""
    return await _decide(db, admin, release_id, "finance", payload)


@router.post("/escrow-releases/{release_id}/logistics-decision", response_model=ReleaseOut, response_model_by_alias=True)
async def logistics_decision(release_id: str, payload: ReleaseDecisionIn, admin: CanApproveReleasesLogistics,
                             db: DbSession) -> ReleaseOut:
    """Logistics confirms the goods side (shipped, or accepted) or refuses."""
    return await _decide(db, admin, release_id, "logistics", payload)


@router.get("/merchanting-clocks", response_model=ClocksOverviewOut, response_model_by_alias=True)
async def merchanting_clocks(_: CanViewFinance, db: DbSession) -> ClocksOverviewOut:
    """Running clocks, nearest deadline first, and defaults in the last twelve months."""
    return ClocksOverviewOut(
        defaults_last_12_months=await clocks.defaults_within(db, utcnow()),
        clocks=[ClockOut(deal_code=d.code, kind=c.kind, started_at=c.started_at, deadline_at=c.deadline_at,
                         completed_at=c.completed_at, warned_at=c.warned_at, defaulted_at=c.defaulted_at)
                for c, d in await clocks.running(db)],
    )


@router.get("/finance-alerts", response_model=ItemList[AlertOut], response_model_by_alias=True)
async def finance_alerts(_: CanViewFinance, db: DbSession) -> ItemList[AlertOut]:
    """Alerts nobody has acknowledged yet, newest first."""
    return item_list([AlertOut(id=str(a.id), kind=a.kind, deal_code=d.code if d else None, message=a.message,
                               created_at=a.created_at) for a, d in await clocks.open_alerts(db)])


@router.post("/finance-alerts/{alert_id}/acknowledge", response_model=AlertOut, response_model_by_alias=True)
async def acknowledge_alert(alert_id: str, admin: CanAcknowledgeAlerts, db: DbSession) -> AlertOut:
    alert = await clocks.acknowledge(db, admin.id, parse_uuid(alert_id))
    audit.record_action(db, admin=admin, action="finance.alert_acknowledged", target_type="finance_alert",
                        target_id=alert.id, details={"kind": alert.kind})
    await db.commit()
    return AlertOut(id=str(alert.id), kind=alert.kind, deal_code=None, message=alert.message, created_at=alert.created_at)
