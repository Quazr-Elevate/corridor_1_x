from __future__ import annotations

from datetime import datetime

from app.shared.schemas import CamelModel


class RetentionRunOut(CamelModel):
    id: str
    started_at: datetime
    finished_at: datetime | None
    kyb_retention_years: int
    kyb_documents_deleted: int
    certificates_deleted: int
    branding_cleared: int
    photos_cleared: int
    orphans_deleted: int
    file_errors: int
    note: str | None
