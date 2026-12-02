"""Response builders shared by the trader and admin execution routes."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict
from app.core.time import ensure_aware, utcnow
from app.models.contract import DealDocument
from app.models.deal import Deal
from app.models.execution import DealClaim
from app.modules.claims import ladder
from app.modules.execution import acceptance, inspection, production, shipping
from app.modules.execution.schemas import (
    AcceptanceOut,
    CheckOut,
    ClaimOut,
    DeskAcceptanceOut,
    InspectionOut,
    InspectionResultOut,
    InspectionsOut,
    LimitOut,
    ProductionOut,
    ProductionUpdateOut,
    ShipmentOut,
    ShipmentRiskOut,
    ShippingDocumentOut,
)


async def production_out(db: AsyncSession, deal: Deal) -> ProductionOut:
    risk = await production.open_risk(db, deal.id)
    return ProductionOut(
        deal_code=deal.code, deal_status=deal.status, latest_shipment=await production.latest_shipment(db, deal.id),
        updates=[ProductionUpdateOut(ready_date=u.ready_date, note=u.note, held=bool(u.flags), created_at=u.created_at)
                 for u in await production.updates_of(db, deal.id)],
        risk=ShipmentRiskOut(
            ready_date=risk.ready_date, latest_shipment=risk.latest_shipment, flagged_at=risk.flagged_at,
            notice_due_at=risk.notice_due_at, notice_filed_at=risk.notice_filed_at, notice_reason=risk.notice_reason,
            notice_missed_at=risk.notice_missed_at,
        ) if risk else None,
    )


async def inspections_out(db: AsyncSession, deal: Deal) -> InspectionsOut:
    rows = await inspection.of_deal(db, deal.id)
    try:
        limits = await inspection.limits_of(db, deal)
    except Conflict:
        limits = []
    return InspectionsOut(
        deal_code=deal.code, deal_status=deal.status,
        limits=[LimitOut(parameter_id=l["parameter_id"], name=l["name"], value=str(l["value"]), operator=l["operator"])
                for l in limits],
        inspections=[InspectionOut(
            id=str(i.id), attempt=i.attempt, agency=i.agency, inspection_point=i.inspection_point,
            scheduled_for=i.scheduled_for, ready_date=i.ready_date, status=i.status,
            reinspection_fee_minor=i.reinspection_fee_minor, reinspection_fee_currency=i.reinspection_fee_currency,
            certificate_filename=i.certificate_filename,
            results=[InspectionResultOut(**{**r, "value": str(r["value"]), "limit": str(r["limit"])}) for r in i.results]
            if i.results else None,
            container_nos=i.container_nos, seal_nos=i.seal_nos, retained_seal_no=i.retained_seal_no,
            booked_at=i.booked_at, resulted_at=i.resulted_at, confirmed_at=i.confirmed_at,
        ) for i in rows],
        can_cancel=deal.status == "IN_PRODUCTION" and sum(1 for i in rows if i.status == "failed") >= 2,
    )


async def shipment_out(db: AsyncSession, deal: Deal) -> ShipmentOut:
    s = await shipping.shipment_of(db, deal.id)
    return ShipmentOut(
        deal_code=deal.code, deal_status=deal.status,
        booked_in_name_of=s.booked_in_name_of if s else None, carrier=s.carrier if s else None,
        booking_ref=s.booking_ref if s else None, vessel=s.vessel if s else None, voyage=s.voyage if s else None,
        port_of_loading=s.port_of_loading if s else None, port_of_discharge=s.port_of_discharge if s else None,
        etd=s.etd if s else None, eta=s.eta if s else None, shipped_at=s.shipped_at if s else None,
        documents=[ShippingDocumentOut(
            id=str(d.id), kind=d.kind, leg=d.leg, source=d.source, number=d.number, filename=d.filename,
            content_sha256=d.content_sha256, fields=d.fields,
            checks=[CheckOut(**c) for c in d.checks] if d.checks is not None else None, passed=d.passed,
            created_at=d.created_at,
        ) for d in await shipping.documents_of(db, deal.id)],
    )


async def acceptance_out(db: AsyncSession, deal: Deal) -> AcceptanceOut:
    s = await shipping.shipment_of(db, deal.id)
    ends = ensure_aware(s.claim_window_ends_at) if s and s.claim_window_ends_at else None
    within = ends is not None and utcnow() <= ends
    return AcceptanceOut(
        deal_code=deal.code, status=deal.status, arrived_at=s.arrived_at if s else None, claim_window_ends_at=ends,
        can_accept=deal.status == "DELIVERED", can_claim=deal.status in ("ARRIVED", "DELIVERED") and within,
        claim_open=await ladder.open_claim(db, deal.id) is not None,
        currency=await db.scalar(select(DealDocument.currency).where(
            DealDocument.deal_id == deal.id, DealDocument.kind == "contract", DealDocument.side == "buyer",
            DealDocument.status == "effective")),
    )


async def desk_acceptance_out(db: AsyncSession, deal: Deal) -> DeskAcceptanceOut:
    s = await shipping.shipment_of(db, deal.id)
    claims = await db.scalars(select(DealClaim).where(DealClaim.deal_id == deal.id).order_by(DealClaim.raised_at))
    return DeskAcceptanceOut(
        deal_code=deal.code, status=deal.status, arrived_at=s.arrived_at if s else None,
        delivered_at=s.delivered_at if s else None, claim_window_ends_at=s.claim_window_ends_at if s else None,
        claims=[ClaimOut(id=str(c.id), reason=c.reason, status=c.status, raised_at=c.raised_at, settled_at=c.settled_at,
                         settlement_note=c.settlement_note) for c in claims],
        settlement_problems=await acceptance.settlement_problems(db, deal) if deal.status == "ACCEPTED" else [],
    )
