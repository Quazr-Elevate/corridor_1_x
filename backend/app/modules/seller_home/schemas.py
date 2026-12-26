"""A seller's own work. Unopened matches use only free inbox fields."""
from datetime import date, datetime
from typing import Literal

from app.shared.schemas import CamelModel

Period = Literal["7d", "30d", "12m"]
Group = Literal[
    "matches", "quotes", "samples", "negotiations", "fulfilment", "health",
    "due", "missed", "trades", "shipments", "sent",
]


class SellerItem(CamelModel):
    id: str
    product: str
    state: str
    deadline: datetime | None = None
    deal_code: str | None = None
    quantity: str | None = None
    origin: str | None = None
    destination: str | None = None
    shipped_at: datetime | None = None
    eta: date | None = None
    vessel: str | None = None


class SellerQueue(CamelModel):
    total: int
    items: list[SellerItem]


class SalesSeries(CamelModel):
    currency: str
    amounts_minor: list[int]
    previous_minor: int


class ScheduledPayment(CamelModel):
    amount_minor: int
    currency: str
    due_at: datetime | None
    due_event: str
    deal_code: str
    rfq_id: str


class SellerHome(CamelModel):
    as_of: datetime
    period: Period
    dates: list[date]
    sales: list[SalesSeries]
    payment: ScheduledPayment | None
    queues: dict[Group, SellerQueue]
    matched: int
    quoted: int
    negotiated: int
    contracted: int
    on_time: int
