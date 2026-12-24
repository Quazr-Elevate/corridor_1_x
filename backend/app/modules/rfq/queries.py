"""Read the deadline consistently between hourly expiry runs (CX-179)."""
from datetime import datetime

from sqlalchemy import and_, case, select

from app.core.time import utcnow
from app.models.deal import Deal, DealStatus
from app.models.rfq import Rfq, RfqStatus as R


def expiry_due(now: datetime):
    """An offer moves the deal past RFQ_OPEN, even if its request is still matched."""
    open_deal = select(Deal.id).where(Deal.id == Rfq.deal_id, Deal.status == DealStatus.RFQ_OPEN)
    return and_(
        Rfq.status.in_((*R.QUEUE, R.matched)),
        Rfq.expires_at.is_not(None),
        Rfq.expires_at < now,
        open_deal.correlate(Rfq).exists(),
    )


def visible_status():
    return case((expiry_due(utcnow()), R.expired), else_=Rfq.status)


def waiting_for_desk():
    return and_(Rfq.status.in_(R.QUEUE), ~expiry_due(utcnow()))
