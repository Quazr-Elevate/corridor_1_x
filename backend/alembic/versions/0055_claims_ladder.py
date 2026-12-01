"""Claims ladder: rungs, evidence, child claims, refunds, the claim reserve

Revision ID: 0055_claims_ladder
Revises: 0054_acceptance
Create Date: 2026-12-01

M6 · S13, CX-124, CX-125 (A-088); docs/04_data_model.md → "Claims ladder (0055)".

* ``deal_claims``: status becomes the ladder (raised, review, survey, offer,
  escalated, settled, withdrawn; open claims from 0054 become ``raised``),
  with the amount claimed, the offer, the settled amount and a shortfall
  approval.
* new ``claim_evidence``, ``child_claims``, ``claim_refunds``,
  ``refund_approvals``.
* ``payment_milestones.deducted_minor`` (0 for every existing row).
* ``ledger_entries`` may use the ``claim_reserve`` account. On SQLite the
  table is rebuilt for that, so its insert-only triggers are put back.

Reversible while no claim reserve has been posted (the ledger can't drop an
account it holds lines for).
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0055_claims_ladder"
down_revision: Union[str, None] = "0054_acceptance"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_ACCOUNTS = ("bank", "buyer_receivable", "buyer_escrow", "seller_payable", "retention", "corridor_margin",
                "fx_gain_loss", "fees")
NEW_ACCOUNTS = (*OLD_ACCOUNTS, "claim_reserve")
OPEN_NEW = sa.text("status IN ('raised', 'review', 'survey', 'offer', 'escalated')")
OPEN_OLD = sa.text("status = 'open'")
NEW_STATUSES = "status IN ('raised', 'review', 'survey', 'offer', 'escalated', 'settled', 'withdrawn')"
# A copy of 0044's SQLite guards on ledger_entries: a rebuilt table loses them.
SQLITE_LEDGER_GUARDS = [
    f"CREATE TRIGGER trg_ledger_entries_insert_only_{o.lower()} BEFORE {o} ON ledger_entries "
    "BEGIN SELECT RAISE(ABORT, 'ledger_insert_only'); END"
    for o in ("UPDATE", "DELETE")
]


def _accounts(values: tuple[str, ...]) -> str:
    return "account IN (" + ", ".join(f"'{v}'" for v in values) + ")"


def _set_ledger_accounts(values: tuple[str, ...]) -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE ledger_entries DROP CONSTRAINT ck_ledger_entries_account")
        op.execute(f"ALTER TABLE ledger_entries ADD CONSTRAINT ck_ledger_entries_account CHECK ({_accounts(values)})")
        return
    for o in ("update", "delete"):
        op.execute(f"DROP TRIGGER IF EXISTS trg_ledger_entries_insert_only_{o}")
    with op.batch_alter_table("ledger_entries", recreate="always") as batch:
        batch.drop_constraint("ck_ledger_entries_account", type_="check")
        batch.create_check_constraint("ck_ledger_entries_account", _accounts(values))
    for sql in SQLITE_LEDGER_GUARDS:
        op.execute(sql)


def upgrade() -> None:
    op.drop_index("uq_deal_claims_open", table_name="deal_claims")
    with op.batch_alter_table("deal_claims") as batch:
        batch.drop_constraint("ck_deal_claims_status", type_="check")
    op.execute("UPDATE deal_claims SET status = 'raised' WHERE status = 'open'")
    with op.batch_alter_table("deal_claims") as batch:
        batch.add_column(sa.Column("amount_minor", sa.BigInteger(), nullable=True))
        batch.add_column(sa.Column("currency", sa.String(3), nullable=True))
        batch.add_column(sa.Column("offer_minor", sa.BigInteger(), nullable=True))
        batch.add_column(sa.Column("offer_note", sa.String(1000), nullable=True))
        batch.add_column(sa.Column("shortfall_limit_minor", sa.BigInteger(), nullable=True))
        batch.add_column(sa.Column("shortfall_reason", sa.String(500), nullable=True))
        batch.add_column(sa.Column("shortfall_approved_by", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("settled_minor", sa.BigInteger(), nullable=True))
        batch.create_foreign_key("fk_deal_claims_shortfall_approved_by", "admin_users", ["shortfall_approved_by"], ["id"],
                                 ondelete="SET NULL")
        batch.create_check_constraint("ck_deal_claims_status", NEW_STATUSES)
        batch.create_check_constraint("ck_deal_claims_amount", "amount_minor IS NULL OR amount_minor > 0")
        batch.create_check_constraint("ck_deal_claims_offer", "status <> 'offer' OR offer_minor IS NOT NULL")
        batch.create_check_constraint("ck_deal_claims_settled_minor", "settled_minor IS NULL OR settled_minor >= 0")
    op.create_index("uq_deal_claims_open", "deal_claims", ["deal_id"], unique=True,
                    sqlite_where=OPEN_NEW, postgresql_where=OPEN_NEW)

    op.create_table(
        "claim_evidence",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("storage_key", sa.String(300), nullable=False),
        sa.Column("content_sha256", sa.String(64), nullable=False),
        sa.Column("filename", sa.String(300), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("uploaded_by_admin", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('photo', 'survey', 'other')", name="ck_claim_evidence_kind"),
        sa.CheckConstraint("(uploaded_by_user_id IS NULL) <> (uploaded_by_admin IS NULL)",
                           name="ck_claim_evidence_uploader"),
        sa.ForeignKeyConstraint(["claim_id"], ["deal_claims.id"], ondelete="RESTRICT", name="fk_claim_evidence_claim_id"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="SET NULL", name="fk_claim_evidence_user"),
        sa.ForeignKeyConstraint(["uploaded_by_admin"], ["admin_users.id"], ondelete="SET NULL",
                                name="fk_claim_evidence_admin"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_claim_evidence_claim", "claim_evidence", ["claim_id", "created_at"])
    op.create_table(
        "child_claims",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("against", sa.String(8), nullable=False),
        sa.Column("recoverable_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("applied_minor", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(500), nullable=False),
        sa.Column("bank_reference", sa.String(60), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("against IN ('seller', 'insurer')", name="ck_child_claims_against"),
        sa.CheckConstraint("status IN ('open', 'applied', 'recovered', 'rejected')", name="ck_child_claims_status"),
        sa.CheckConstraint("recoverable_minor > 0", name="ck_child_claims_recoverable"),
        sa.CheckConstraint("applied_minor >= 0 AND applied_minor <= recoverable_minor", name="ck_child_claims_applied"),
        sa.CheckConstraint("status <> 'recovered' OR bank_reference IS NOT NULL", name="ck_child_claims_recovered"),
        sa.ForeignKeyConstraint(["claim_id"], ["deal_claims.id"], ondelete="RESTRICT", name="fk_child_claims_claim_id"),
        sa.ForeignKeyConstraint(["created_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_child_claims_created_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_child_claims_claim", "child_claims", ["claim_id"])
    op.create_table(
        "claim_refunds",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("bank_account_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_by", sa.Uuid(), nullable=True),
        sa.Column("bank_reference", sa.String(60), nullable=True),
        sa.Column("rejected_reason", sa.String(300), nullable=True),
        sa.CheckConstraint("status IN ('requested', 'approved', 'paid', 'rejected')", name="ck_claim_refunds_status"),
        sa.CheckConstraint("amount_minor > 0", name="ck_claim_refunds_amount"),
        sa.CheckConstraint("status <> 'paid' OR (paid_at IS NOT NULL AND bank_reference IS NOT NULL)",
                           name="ck_claim_refunds_paid"),
        sa.CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_claim_refunds_rejected"),
        sa.ForeignKeyConstraint(["claim_id"], ["deal_claims.id"], ondelete="RESTRICT", name="fk_claim_refunds_claim_id"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], ondelete="RESTRICT", name="fk_claim_refunds_deal_id"),
        sa.ForeignKeyConstraint(["bank_account_id"], ["bank_accounts.id"], ondelete="RESTRICT",
                                name="fk_claim_refunds_bank_account_id"),
        sa.ForeignKeyConstraint(["requested_by"], ["admin_users.id"], ondelete="RESTRICT",
                                name="fk_claim_refunds_requested_by"),
        sa.ForeignKeyConstraint(["paid_by"], ["admin_users.id"], ondelete="SET NULL", name="fk_claim_refunds_paid_by"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_claim_refunds_live", "claim_refunds", ["claim_id"], unique=True,
                    sqlite_where=sa.text("status <> 'rejected'"), postgresql_where=sa.text("status <> 'rejected'"))
    op.create_table(
        "refund_approvals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("refund_id", sa.Uuid(), nullable=False),
        sa.Column("admin_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["refund_id"], ["claim_refunds.id"], ondelete="RESTRICT",
                                name="fk_refund_approvals_refund_id"),
        sa.ForeignKeyConstraint(["admin_id"], ["admin_users.id"], ondelete="RESTRICT", name="fk_refund_approvals_admin_id"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("refund_id", "admin_id", name="uq_refund_approvals_person"),
    )

    with op.batch_alter_table("payment_milestones") as batch:
        batch.add_column(sa.Column("deducted_minor", sa.BigInteger(), nullable=False, server_default="0"))
        batch.create_check_constraint("ck_payment_milestones_deducted",
                                      "deducted_minor >= 0 AND deducted_minor <= amount_minor")
    _set_ledger_accounts(NEW_ACCOUNTS)


def downgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT count(*) FROM ledger_entries WHERE account = 'claim_reserve'")).scalar():
        raise RuntimeError("Claim reserves have been posted; the ledger can't drop the claim_reserve account.")
    _set_ledger_accounts(OLD_ACCOUNTS)
    with op.batch_alter_table("payment_milestones") as batch:
        batch.drop_constraint("ck_payment_milestones_deducted", type_="check")
        batch.drop_column("deducted_minor")
    op.drop_table("refund_approvals")
    op.drop_index("uq_claim_refunds_live", table_name="claim_refunds")
    op.drop_table("claim_refunds")
    op.drop_index("ix_child_claims_claim", table_name="child_claims")
    op.drop_table("child_claims")
    op.drop_index("ix_claim_evidence_claim", table_name="claim_evidence")
    op.drop_table("claim_evidence")
    op.drop_index("uq_deal_claims_open", table_name="deal_claims")
    with op.batch_alter_table("deal_claims") as batch:
        for name in ("ck_deal_claims_status", "ck_deal_claims_amount", "ck_deal_claims_offer",
                     "ck_deal_claims_settled_minor"):
            batch.drop_constraint(name, type_="check")
        batch.drop_constraint("fk_deal_claims_shortfall_approved_by", type_="foreignkey")
        for col in ("settled_minor", "shortfall_approved_by", "shortfall_reason", "shortfall_limit_minor",
                    "offer_note", "offer_minor", "currency", "amount_minor"):
            batch.drop_column(col)
    # Withdrawn claims never had the old shape's settlement; they read as settled with a note.
    op.execute("UPDATE deal_claims SET settled_at = COALESCE(settled_at, raised_at), "
               "settlement_note = COALESCE(settlement_note, 'Withdrawn by the buyer.') WHERE status = 'withdrawn'")
    op.execute("UPDATE deal_claims SET status = CASE WHEN status IN ('settled', 'withdrawn') THEN 'settled' "
               "ELSE 'open' END")
    with op.batch_alter_table("deal_claims") as batch:
        batch.create_check_constraint("ck_deal_claims_status", "status IN ('open', 'settled')")
    op.create_index("uq_deal_claims_open", "deal_claims", ["deal_id"], unique=True,
                    sqlite_where=OPEN_OLD, postgresql_where=OPEN_OLD)
