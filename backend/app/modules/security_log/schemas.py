from __future__ import annotations

from datetime import datetime

from app.shared.schemas import CamelModel


class SecurityAlertOut(CamelModel):
    id: str
    check_name: str
    subject: str
    count: int
    threshold: int
    message: str
    window_start: datetime
    created_at: datetime
