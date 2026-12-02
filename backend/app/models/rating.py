"""Ratings after a deal closes (M6 · S13, CX-126, A-088).

Each side rates the other's company once per deal, 1 to 5 with an optional
comment, and can change it until ``locks_at`` (30 days after the close).
Only locked ratings count, and a company's average is shown only once it
has three of them, so no single deal can be traced back to a score."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, SmallInteger, String, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime


class DealRating(Base):
    __tablename__ = "deal_ratings"
    __table_args__ = (
        UniqueConstraint("deal_id", "rater_business_id", name="uq_deal_ratings_rater"),
        Index("ix_deal_ratings_rated", "rated_business_id", "locks_at"),
        CheckConstraint("score BETWEEN 1 AND 5", name="ck_deal_ratings_score"),
        CheckConstraint("rater_side IN ('buyer', 'seller')", name="ck_deal_ratings_side"),
        CheckConstraint("rater_business_id <> rated_business_id", name="ck_deal_ratings_not_self"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_deal_ratings_deal_id"), nullable=False
    )
    rater_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_deal_ratings_rater_business_id"), nullable=False
    )
    rated_business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="RESTRICT", name="fk_deal_ratings_rated_business_id"), nullable=False
    )
    rater_side: Mapped[str] = mapped_column(String(6), nullable=False)
    rated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL", name="fk_deal_ratings_rated_by_user_id"), nullable=True
    )
    score: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    #: Editable until then; counted in the company's average from then.
    locks_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
