"""Response builders shared by the trader and admin execution routes."""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.deal import Deal
from app.modules.execution import production
from app.modules.execution.schemas import ProductionOut, ProductionUpdateOut, ShipmentRiskOut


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
