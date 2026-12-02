from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from app.shared.schemas import CamelModel, RequestModel, text


class ObligationIn(RequestModel):
    kind: Literal["licence_renewal", "bank_report", "other"]
    subject: text(200, 5)  # type: ignore[valid-type]
    due_on: date
    owner_role: Literal["super_admin", "reviewer", "trade_desk", "desk_manager", "finance", "finance_manager",
                        "logistics"]
    recurrence: Literal["none", "monthly", "quarterly", "yearly"] = "none"


class ObligationNoteIn(RequestModel):
    note: text(300, 3)  # type: ignore[valid-type]


class DocumentExpiryIn(RequestModel):
    #: None removes the expiry date.
    expires_on: date | None


class ObligationOut(CamelModel):
    id: str
    kind: str
    subject: str
    due_on: date
    owner_role: str
    recurrence: str
    status: str
    overdue: bool
    generated: bool
    done_at: datetime | None
    note: str | None
