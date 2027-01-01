"""The approved price of a live listing

Revision ID: 0059_approved_price
Revises: 0058_retention
Create Date: 2026-12-30

CX-225 (A-071); docs/04_data_model.md → "Approved price (0059)".

* ``products.approved_price_min``, ``approved_price_max``: the price range a
  reviewer last approved. A later edit is measured against it, so small
  steps can't walk the price away without a review.
* Backfill: published and paused listings take their current price, because
  the price approved earlier wasn't kept.

Reversible; the downgrade forgets the approved prices.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0059_approved_price"
down_revision: Union[str, None] = "0058_retention"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("products", sa.Column("approved_price_min", sa.Numeric(12, 2), nullable=True))
    op.add_column("products", sa.Column("approved_price_max", sa.Numeric(12, 2), nullable=True))
    op.execute("UPDATE products SET approved_price_min = price_per_unit, approved_price_max = price_max "
               "WHERE status IN ('published', 'paused')")


def downgrade() -> None:
    op.drop_column("products", "approved_price_max")
    op.drop_column("products", "approved_price_min")
