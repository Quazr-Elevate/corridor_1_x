"""Close job, ratings and the retained sample

Revision ID: 0056_close_and_ratings
Revises: 0055_claims_ladder
Create Date: 2026-12-02

M6 · S13, CX-126 (A-088); docs/04_data_model.md → "Close, ratings and the retained sample (0056)".

* new ``deal_ratings``: one per deal and rating company, 1–5, editable until
  ``locks_at``.
* ``samples``: what happened to the hub's retained half (return or destroy),
  when and by whom.
* ``finance_alerts.kind`` allows ``close_blocked``.

No existing rows change. Reversible; the downgrade deletes ratings and
``close_blocked`` alerts and forgets sample dispositions.
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0056_close_and_ratings"
down_revision: Union[str, None] = "0055_claims_ladder"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_KINDS = ("deadline_near", "deadline_missed", "second_default", "settlement_blocked")
OLD_KINDS = f"kind IN {_KINDS}"
NEW_KINDS = f"kind IN {(*_KINDS, 'close_blocked')}"


def upgrade() -> None:
    op.create_table(
        "deal_ratings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("rater_business_id", sa.Uuid(), nullable=False),
        sa.Column("rated_business_id", sa.Uuid(), nullable=False),
        sa.Column("rater_side", sa.String(6), nullable=False),
        sa.Column("rated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.Column("comment", sa.String(500), nullable=True),
        sa.Column("locks_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("score BETWEEN 1 AND 5", name="ck_deal_ratings_score"),
        sa.CheckConstraint("rater_side IN ('buyer', 'seller')", name="ck_deal_ratings_side"),
        sa.CheckConstraint("rater_business_id <> rated_business_id", name="ck_deal_ratings_not_self"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_deal_ratings_deal_id"),
        sa.ForeignKeyConstraint(["rater_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_deal_ratings_rater_business_id"),
        sa.ForeignKeyConstraint(["rated_business_id"], ["businesses.id"], ondelete="RESTRICT",
                                name="fk_deal_ratings_rated_business_id"),
        sa.ForeignKeyConstraint(["rated_by_user_id"], ["users.id"], ondelete="SET NULL",
                                name="fk_deal_ratings_rated_by_user_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("deal_id", "rater_business_id", name="uq_deal_ratings_rater"),
    )
    op.create_index("ix_deal_ratings_rated", "deal_ratings", ["rated_business_id", "locks_at"])
    with op.batch_alter_table("samples") as batch:
        batch.add_column(sa.Column("retained_disposition", sa.String(8), nullable=True))
        batch.add_column(sa.Column("retained_disposed_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("retained_disposed_by", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("retained_note", sa.String(300), nullable=True))
        batch.create_foreign_key("fk_samples_retained_disposed_by", "admin_users", ["retained_disposed_by"], ["id"],
                                 ondelete="SET NULL")
        batch.create_check_constraint("ck_samples_retained_disposition",
                                      "retained_disposition IS NULL OR retained_disposition IN ('return', 'destroy')")
        batch.create_check_constraint(
            "ck_samples_retained_disposed",
            "retained_disposition IS NULL OR (retained_seal_no IS NOT NULL AND retained_disposed_at IS NOT NULL)",
        )
    with op.batch_alter_table("finance_alerts") as batch:
        batch.drop_constraint("ck_finance_alerts_kind", type_="check")
        batch.create_check_constraint("ck_finance_alerts_kind", NEW_KINDS)


def downgrade() -> None:
    op.execute("DELETE FROM finance_alerts WHERE kind = 'close_blocked'")
    with op.batch_alter_table("finance_alerts") as batch:
        batch.drop_constraint("ck_finance_alerts_kind", type_="check")
        batch.create_check_constraint("ck_finance_alerts_kind", OLD_KINDS)
    with op.batch_alter_table("samples") as batch:
        batch.drop_constraint("ck_samples_retained_disposed", type_="check")
        batch.drop_constraint("ck_samples_retained_disposition", type_="check")
        batch.drop_constraint("fk_samples_retained_disposed_by", type_="foreignkey")
        batch.drop_column("retained_note")
        batch.drop_column("retained_disposed_by")
        batch.drop_column("retained_disposed_at")
        batch.drop_column("retained_disposition")
    op.drop_index("ix_deal_ratings_rated", table_name="deal_ratings")
    op.drop_table("deal_ratings")
