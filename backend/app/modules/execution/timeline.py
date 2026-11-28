"""Each party's view of a deal from contract to close (M5 · S11, CX-119, A-086).

Driven by the deal's status: the steps, when each was reached, and the
viewer's own next step. Shipment shows the vessel and ETA only. A party sees
its own leg's B/L number and never the other leg's; the desk sees both."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.deal import Deal, DealEvent
from app.models.deal import DealStatus as S
from app.modules.execution import document_release, shipping

STEPS = (
    (S.CONTRACTED, "Contracts in effect"),
    (S.ADVANCE_PAID, "Paid to start"),
    (S.IN_PRODUCTION, "In production"),
    (S.INSPECTED, "Inspected"),
    (S.SHIPPED, "Shipped"),
    (S.ARRIVED, "Arrived"),
    (S.DELIVERED, "Delivered"),
    (S.ACCEPTED, "Accepted"),
    (S.SETTLED, "Settled"),
    (S.CLOSED, "Closed"),
)
ORDER = [s for s, _ in STEPS]

NEXT = {
    "buyer": {
        S.CONTRACTED: "Pay what is due before production; see your payments.",
        S.ADVANCE_PAID: "Nothing for you to do: the seller starts production.",
        S.IN_PRODUCTION: "The goods are being produced. An independent inspection follows.",
        S.INSPECTED: "The goods passed inspection and ship next.",
        S.SHIPPED: "The goods are on the water. Pay against documents if your terms say so.",
        S.ARRIVED: "The goods have arrived. Clear and collect them.",
        S.DELIVERED: "Check the goods, then accept them or raise a claim within your claim window.",
        S.ACCEPTED: "Accepted. Corridor One X settles the deal.",
        S.SETTLED: "Settled.",
        S.CLOSED: "Closed.",
        S.DISPUTED: "Your claim is with Corridor One X.",
        S.CANCELLED: "This deal was cancelled.",
    },
    "seller": {
        S.CONTRACTED: "Wait for the buyer's payment; Corridor One X tells you when to start.",
        S.ADVANCE_PAID: "Start production and post your ready date.",
        S.IN_PRODUCTION: "Keep your ready date current. The inspection is booked 7 days ahead.",
        S.INSPECTED: "Load the inspected containers. Corridor One X has booked the vessel.",
        S.SHIPPED: "Shipped. Payment follows your contract's terms.",
        S.ARRIVED: "The goods have arrived at destination.",
        S.DELIVERED: "Delivered. The buyer is checking the goods.",
        S.ACCEPTED: "Accepted. Your retention is released at settlement.",
        S.SETTLED: "Settled.",
        S.CLOSED: "Closed.",
        S.DISPUTED: "A claim was raised; Corridor One X will contact you.",
        S.CANCELLED: "This deal was cancelled.",
    },
    "desk": {
        S.CONTRACTED: "Finance: clear the buyer's payment due before production.",
        S.ADVANCE_PAID: "Logistics: confirm production has started.",
        S.IN_PRODUCTION: "Logistics: book and record the inspection.",
        S.INSPECTED: "Logistics: book the vessel, generate and upload documents, mark shipped.",
        S.SHIPPED: "Logistics: record arrival.",
        S.ARRIVED: "Logistics: record delivery.",
        S.DELIVERED: "Wait for the buyer's acceptance or claim.",
        S.ACCEPTED: "Finance: settle both legs.",
        S.SETTLED: "Close the deal.",
        S.CLOSED: "Nothing left to do.",
        S.DISPUTED: "Desk: work the claim.",
        S.CANCELLED: "Cancelled.",
    },
}


@dataclass(frozen=True)
class Step:
    status: str
    label: str
    state: str  # done | current | upcoming
    reached_at: datetime | None


@dataclass(frozen=True)
class Timeline:
    deal_code: str
    status: str
    steps: list[Step]
    next_step: str
    vessel: str | None
    eta: date | None
    bl_numbers: dict[str, str]


async def build(db: AsyncSession, deal: Deal, viewer: str) -> Timeline:
    """``viewer`` is ``buyer``, ``seller`` or ``desk``."""
    reached: dict[str, datetime] = {}
    for event in await db.scalars(select(DealEvent).where(DealEvent.deal_id == deal.id).order_by(DealEvent.created_at)):
        reached.setdefault(event.to_status, event.created_at)
    current = ORDER.index(deal.status) if deal.status in ORDER else -1
    if current == -1:  # disputed or cancelled: the last step actually reached is where it stopped
        current = max((ORDER.index(s) for s in reached if s in ORDER), default=-1)
    steps = [
        Step(status, label, "done" if i < current or (i == current and deal.status not in ORDER) else
             "current" if i == current else "upcoming", reached.get(status))
        for i, (status, label) in enumerate(STEPS)
    ]
    shipment = await shipping.shipment_of(db, deal.id)
    bills = {d.leg: d.number for d in await shipping.documents_of(db, deal.id) if d.kind == "bill_of_lading"}
    if viewer != "desk":
        bills = {leg: n for leg, n in bills.items() if leg == viewer}
    if viewer == "buyer" and not await document_release.released(db, deal.id):
        bills = {}  # the B/L number is the buyer's only once the documents are released (CX-120)
    return Timeline(
        deal_code=deal.code, status=deal.status, steps=steps,
        next_step=NEXT[viewer].get(deal.status, "Corridor One X is preparing the contracts."),
        vessel=shipment.vessel if shipment else None, eta=shipment.eta if shipment else None, bl_numbers=bills,
    )
