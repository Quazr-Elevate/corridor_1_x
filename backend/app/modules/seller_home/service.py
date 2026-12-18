"""Read-only Seller Home. Never open an RFQ, advance the expiry job or buy credits here."""
from __future__ import annotations

from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import utcnow
from app.models.contract import DealDocument
from app.models.deal import Deal, DealStatus as D
from app.models.execution import Shipment
from app.models.negotiation import Sample, TermSheet
from app.models.payment import PaymentMilestone
from app.models.product import ListingStatus, Product
from app.models.quote import Quote
from app.models.rfq import Rfq, RfqMatch, RfqStatus as R
from app.modules.seller_home.schemas import (
    Group, Period, SalesSeries, ScheduledPayment, SellerHome, SellerItem, SellerQueue,
)


def _month(day: datetime, delta: int) -> datetime:
    year, month = divmod(day.month - 1 + delta, 12)
    return day.replace(year=day.year + year, month=month + 1, day=1)


def _bins(now: datetime, period: Period) -> tuple[datetime, list[datetime]]:
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "12m":
        return _month(today, -23), [_month(today, n) for n in range(-11, 1)]
    days, step = (7, 1) if period == "7d" else (30, 5)
    start = today - timedelta(days=days - 1)
    return start - timedelta(days=days), [start + timedelta(days=n) for n in range(0, days, step)]


def _matches(owner: UUID) -> Select:
    return (
        select(Rfq.id, Rfq.product_name, Rfq.expires_at, RfqMatch.viewed_at)
        .select_from(RfqMatch).join(Rfq, Rfq.id == RfqMatch.rfq_id)
        .join(Deal, Deal.id == Rfq.deal_id)
        .outerjoin(Quote, and_(Quote.match_id == RfqMatch.id, Quote.seller_business_id == owner))
        .where(RfqMatch.seller_business_id == owner, RfqMatch.status == "confirmed")
    )


def _queue(owner: UUID, group: Group, now: datetime, start: datetime) -> Select:
    if group == "health":
        return (
            select(Product.id, Product.name.label("product"), Product.status.label("state"),
                   Product.price_valid_until)
            .where(Product.business_id == owner, Product.deleted_at.is_(None), or_(
                Product.status.in_((ListingStatus.draft, ListingStatus.paused, ListingStatus.rejected)),
                and_(Product.status == ListingStatus.published, Product.price_valid_until < now.date()),
            )).order_by(Product.updated_at.desc(), Product.id)
        )

    if group in ("matches", "quotes", "due", "missed", "sent"):
        query = _matches(owner).with_only_columns(
            Rfq.id, Rfq.product_name.label("product"), Rfq.expires_at.label("deadline"),
            Rfq.quantity, Rfq.unit, RfqMatch.viewed_at,
        )
        if group == "sent":
            return query.where(Quote.id.is_not(None), Rfq.status == R.matched).order_by(
                Quote.created_at.desc(), Rfq.id)
        query = query.where(Quote.id.is_(None))
        if group == "missed":
            # The scheduled expiry worker may not yet have run. Never count a
            # buyer choosing a competing offer as a missed seller deadline.
            return query.where(
                Rfq.expires_at >= start, Rfq.expires_at < now,
                or_(Rfq.status == R.expired, and_(Rfq.status == R.matched, Deal.status.in_((D.RFQ_OPEN, D.QUOTED)))),
            ).order_by(Rfq.expires_at.desc(), Rfq.id)
        query = query.where(
            Rfq.status == R.matched, Deal.status.in_((D.RFQ_OPEN, D.QUOTED)),
            or_(Rfq.expires_at.is_(None), Rfq.expires_at >= now),
        ).order_by(Rfq.expires_at.asc().nulls_last(), Rfq.id)
        if group == "due":
            return query.where(Rfq.expires_at <= now + timedelta(hours=24))
        return query.where(RfqMatch.viewed_at.is_(None) if group == "matches" else RfqMatch.viewed_at.is_not(None))

    # A shipment, payment or negotiation belongs only to the selected seller.
    query = (
        select(Rfq.id, Rfq.product_name.label("product"), Deal.code.label("deal_code"), Deal.status.label("state"))
        .select_from(Deal).join(Rfq, Rfq.deal_id == Deal.id)
        .where(Deal.seller_business_id == owner, Deal.status.not_in(D.FINAL))
    )
    if group == "shipments":
        return (
            query.join(Shipment, Shipment.deal_id == Deal.id)
            .join(DealDocument, and_(DealDocument.deal_id == Deal.id, DealDocument.side == "seller",
                                     DealDocument.kind == "contract", DealDocument.status == "effective"))
            .join(TermSheet, TermSheet.id == DealDocument.term_sheet_id)
            .where(Deal.status == D.SHIPPED, Shipment.arrived_at.is_(None))
            .add_columns(TermSheet.quantity, TermSheet.unit, TermSheet.port_of_loading.label("origin"),
                         TermSheet.destination_port.label("destination"), Shipment.shipped_at,
                         Shipment.vessel, Shipment.eta)
            .order_by(Shipment.eta, Rfq.id)
        )
    if group == "samples":
        query = query.where(select(Sample.id).where(
            Sample.deal_id == Deal.id, Sample.status == "requested").exists())
    elif group == "negotiations":
        query = query.where(Deal.status == D.NEGOTIATING)
    elif group == "fulfilment":
        query = query.where(Deal.status.in_((D.ADVANCE_PAID, D.IN_PRODUCTION, D.INSPECTED)))
    return query.order_by(Deal.updated_at.desc(), Rfq.id)


async def _page(db: AsyncSession, query: Select, group: Group, limit: int, offset: int) -> SellerQueue:
    items = []
    rows = (await db.execute(query.add_columns(func.count().over().label("total")).offset(offset).limit(limit))).all()
    for row in rows:
        data = dict(row._mapping)
        data.pop("total")
        data["id"] = str(row.id)
        if "viewed_at" in data:
            opened = data.pop("viewed_at") is not None
            data["state"] = group if group in ("sent", "missed") else "opened" if opened else "new"
        if "price_valid_until" in data:
            data.pop("price_valid_until")
            if data["state"] == ListingStatus.published:
                data["state"] = "price_expired"
        if "unit" in data:
            unit = data.pop("unit")
            if data["quantity"] is not None:
                data["quantity"] = f"{data['quantity'].normalize():f} {unit}"
        items.append(SellerItem(**data))
    total = rows[0].total if rows else 0
    if not rows and offset:
        total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    return SellerQueue(total=total, items=items)


async def items(db: AsyncSession, owner: UUID, group: Group, period: Period, limit: int, offset: int) -> SellerQueue:
    now = utcnow()
    _, dates = _bins(now, period)
    return await _page(db, _queue(owner, group, now, dates[0]), group, limit, offset)


async def _sales(db: AsyncSession, owner: UUID, previous: datetime, dates: list[datetime]) -> list[SalesSeries]:
    # Bucket in SQL, without applying a conversion rate or combining currencies.
    at = DealDocument.effective_at
    bucket = case(*[(at >= dates[i], i) for i in reversed(range(len(dates)))], else_=-1)
    grouped = select(
        DealDocument.currency, bucket.label("bin"), DealDocument.value_minor,
    ).join(Deal, Deal.id == DealDocument.deal_id).where(
        Deal.seller_business_id == owner, DealDocument.side == "seller",
        DealDocument.kind == "contract", DealDocument.status == "effective", at >= previous,
    ).subquery()
    rows = await db.execute(select(grouped.c.currency, grouped.c.bin, func.sum(grouped.c.value_minor))
                            .group_by(grouped.c.currency, grouped.c.bin).order_by(grouped.c.currency))
    series = {}
    for currency, index, amount in rows:
        if currency not in series:
            series[currency] = SalesSeries(currency=currency, amounts_minor=[0] * len(dates), previous_minor=0)
        if index == -1:
            series[currency].previous_minor = int(amount)
        else:
            series[currency].amounts_minor[index] = int(amount)
    return list(series.values())


async def _next_payment(db: AsyncSession, owner: UUID) -> ScheduledPayment | None:
    m = PaymentMilestone
    row = (await db.execute(
        select((m.amount_minor - m.deducted_minor).label("amount_minor"), m.currency,
               m.due_at, m.due_event, Deal.code, Rfq.id)
        .select_from(m).join(Deal, Deal.id == m.deal_id).join(Rfq, Rfq.deal_id == Deal.id)
        .where(Deal.seller_business_id == owner, m.leg == "seller", m.status == "open",
               m.amount_minor > m.deducted_minor, Deal.status.not_in(D.FINAL))
        .order_by(m.due_at.asc().nulls_last(), m.created_at, m.sequence).limit(1)
    )).first()
    if row is None:
        return None
    return ScheduledPayment(amount_minor=row.amount_minor, currency=row.currency, due_at=row.due_at,
                            due_event=row.due_event, deal_code=row.code, rfq_id=str(row.id))


async def summary(db: AsyncSession, owner: UUID, period: Period) -> SellerHome:
    now = utcnow()
    previous, dates = _bins(now, period)
    start = dates[0]
    queues = {}
    for group in ("matches", "quotes", "samples", "negotiations", "fulfilment", "health", "trades",
                  "shipments", "due", "missed", "sent"):
        queues[group] = await _page(db, _queue(owner, group, now, start), group,
                                    5 if group == "shipments" else 1, 0)

    # Same cohort throughout the funnel. A rival's signed contract must never
    # increment this business's negotiations or contracts.
    selected = Deal.seller_business_id == owner
    effective = select(DealDocument.id).where(
        DealDocument.deal_id == Deal.id, DealDocument.side == "seller",
        DealDocument.kind == "contract", DealDocument.status == "effective",
    ).exists()
    pipeline = _matches(owner).with_only_columns(
        func.count(), func.count(Quote.id),
        func.count(case((selected, 1))), func.count(case((and_(selected, effective), 1))),
    ).where(RfqMatch.confirmed_at >= start)
    matched, quoted, negotiated, contracted = (await db.execute(pipeline)).one()
    answered = await db.scalar(select(func.count(Quote.id)).join(Rfq, Quote.rfq_id == Rfq.id).where(
        Quote.seller_business_id == owner, Quote.created_at >= start,
        or_(Rfq.expires_at.is_(None), Quote.created_at <= Rfq.expires_at),
    ))
    return SellerHome(
        as_of=now, period=period, dates=[d.date() for d in dates],
        sales=await _sales(db, owner, previous, dates), payment=await _next_payment(db, owner),
        queues=queues, matched=matched, quoted=quoted, negotiated=negotiated, contracted=contracted,
        on_time=answered,
    )
