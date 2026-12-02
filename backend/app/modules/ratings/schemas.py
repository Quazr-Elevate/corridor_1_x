from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.shared.schemas import CamelModel, RequestModel, text


class RatingIn(RequestModel):
    score: int = Field(ge=1, le=5)
    comment: text(500) | None = None  # type: ignore[valid-type]


class OwnRatingOut(CamelModel):
    """The caller's own rating on a deal; what the other side wrote isn't shown."""

    deal_code: str
    can_rate: bool
    locks_at: datetime | None
    score: int | None
    comment: str | None
    updated_at: datetime | None


class CompanyRatingOut(CamelModel):
    """A company's locked ratings; empty until there are at least three."""

    company_code: str
    rated: bool
    average: float | None
    count: int | None
