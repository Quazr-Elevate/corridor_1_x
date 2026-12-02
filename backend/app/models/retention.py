"""One run of the data-retention clean-up (M6 · S14, CX-057, CX-015, A-088).
Every run leaves a row, so what was deleted and when can be shown later."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, Index, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime


class RetentionRun(Base):
    __tablename__ = "retention_runs"
    __table_args__ = (
        Index("ix_retention_runs_started", "started_at"),
        CheckConstraint(
            "kyb_documents_deleted >= 0 AND certificates_deleted >= 0 AND branding_cleared >= 0 "
            "AND photos_cleared >= 0 AND orphans_deleted >= 0 AND file_errors >= 0",
            name="ck_retention_runs_counts",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    #: The retention in force for this run, for the record.
    kyb_retention_years: Mapped[int] = mapped_column(Integer, nullable=False)
    kyb_documents_deleted: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    certificates_deleted: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    branding_cleared: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    photos_cleared: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    orphans_deleted: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: Files that couldn't be deleted; with their rows gone they are orphans, and the next run retries them.
    file_errors: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
