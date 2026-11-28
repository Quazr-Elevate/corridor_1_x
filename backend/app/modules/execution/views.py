"""Response builders shared by the trader and admin execution routes."""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict
from app.models.deal import Deal
from app.modules.execution import inspection, production
from app.modules.execution.schemas import (
    InspectionOut,
    InspectionResultOut,
    InspectionsOut,
    LimitOut,
    ProductionOut,
    ProductionUpdateOut,
    ShipmentRiskOut,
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
