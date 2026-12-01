"""Payment milestones (M5 · S10, CX-110, A-083).

When a deal's contracts take effect, each side's payment terms become a list
of milestones: what the buyer pays Corridor One X, and when; what Corridor
One X pays the seller, less a retention held until acceptance. A milestone
names the event its due date runs from and the gate it opens (production,
shipment, the release of documents, a payout)."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UTCDateTime

MILESTONE_KINDS = (
    "advance", "balance", "cad", "lc_payment", "da_payment", "open_account", "escrow_funding", "retention",
)
DUE_EVENTS = ("contract_effective", "shipment", "documents", "acceptance")
GATES = ("start_production", "ship", "release_documents", "pay_seller", "release_retention")
#: ``open`` → ``cleared`` (buyer money received, CX-112) or ``paid`` (seller
#: payout made, CX-121); ``void`` if the deal is cancelled.
MILESTONE_STATUSES = ("open", "cleared", "paid", "void")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class PaymentMilestone(Base):
    __tablename__ = "payment_milestones"
    __table_args__ = (
        UniqueConstraint("deal_id", "leg", "sequence", name="uq_payment_milestones_deal_leg_sequence"),
        Index("ix_payment_milestones_status", "status", "leg"),
        CheckConstraint("leg IN ('buyer', 'seller')", name="ck_payment_milestones_leg"),
        CheckConstraint(_in("kind", MILESTONE_KINDS), name="ck_payment_milestones_kind"),
        CheckConstraint(_in("due_event", DUE_EVENTS), name="ck_payment_milestones_due_event"),
        CheckConstraint(_in("gate", GATES), name="ck_payment_milestones_gate"),
        CheckConstraint(_in("status", MILESTONE_STATUSES), name="ck_payment_milestones_status"),
        CheckConstraint("amount_minor > 0 AND due_days >= 0 AND sequence > 0", name="ck_payment_milestones_amounts"),
        CheckConstraint("deducted_minor >= 0 AND deducted_minor <= amount_minor", name="ck_payment_milestones_deducted"),
        # Buyer money is cleared; seller money is paid. Never the other way round.
        CheckConstraint(
            "(status <> 'cleared' OR leg = 'buyer') AND (status <> 'paid' OR leg = 'seller')",
            name="ck_payment_milestones_status_leg",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_payment_milestones_deal_id"), nullable=False
    )
    contract_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deal_documents.id", ondelete="RESTRICT", name="fk_payment_milestones_contract_id"),
        nullable=False,
    )
    #: ``buyer``: the buyer pays Corridor One X. ``seller``: Corridor One X pays the seller.
    leg: Mapped[str] = mapped_column(String(6), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    #: Taken off by a settled claim's recovery from the seller (A-088); the payout is the rest.
    deducted_minor: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    #: The due date is ``due_days`` after this event, once it happens.
    due_event: Mapped[str] = mapped_column(String(20), nullable=False)
    due_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    due_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    gate: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(8), nullable=False, default="open")
    cleared_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())

    @property
    def payable_minor(self) -> int:
        """What is still owed on this milestone once a claim's offset is taken off."""
        return self.amount_minor - (self.deducted_minor or 0)


PAYOUT_STATUSES = ("requested", "approved", "paid", "rejected")


class SellerPayout(Base):
    """An instruction to pay the seller one milestone (CX-121, A-087).
    Finance asks (the maker); two others with ``payouts.approve`` approve;
    finance records the bank's reference once it is paid in the bank portal."""

    __tablename__ = "seller_payouts"
    __table_args__ = (
        Index("uq_seller_payouts_live", "milestone_id", unique=True,
              sqlite_where=text("status <> 'rejected'"), postgresql_where=text("status <> 'rejected'")),
        CheckConstraint(_in("status", PAYOUT_STATUSES), name="ck_seller_payouts_status"),
        CheckConstraint("amount_minor > 0", name="ck_seller_payouts_amount"),
        CheckConstraint("status <> 'paid' OR (paid_at IS NOT NULL AND bank_reference IS NOT NULL)",
                        name="ck_seller_payouts_paid"),
        CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_seller_payouts_rejected"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_seller_payouts_deal_id"), nullable=False
    )
    milestone_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("payment_milestones.id", ondelete="RESTRICT", name="fk_seller_payouts_milestone_id"),
        nullable=False,
    )
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    #: Fixed at the request: an account replaced afterwards stops the payout.
    bank_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("bank_accounts.id", ondelete="RESTRICT", name="fk_seller_payouts_bank_account_id"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="requested")
    requested_by: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_seller_payouts_requested_by"), nullable=False
    )
    requested_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    paid_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_seller_payouts_paid_by"), nullable=True
    )
    bank_reference: Mapped[str | None] = mapped_column(String(60), nullable=True)
    rejected_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)


class PayoutApproval(Base):
    __tablename__ = "payout_approvals"
    __table_args__ = (UniqueConstraint("payout_id", "admin_id", name="uq_payout_approvals_person"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    payout_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seller_payouts.id", ondelete="RESTRICT", name="fk_payout_approvals_payout_id"), nullable=False
    )
    admin_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_payout_approvals_admin_id"), nullable=False
    )
    note: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())


REFUND_STATUSES = ("requested", "approved", "paid", "rejected")


class ClaimRefund(Base):
    """Paying a settled claim back to the buyer (A-088): finance asks, two
    others holding ``payouts.approve`` approve, finance records the bank's
    reference. One live refund per claim."""

    __tablename__ = "claim_refunds"
    __table_args__ = (
        Index("uq_claim_refunds_live", "claim_id", unique=True,
              sqlite_where=text("status <> 'rejected'"), postgresql_where=text("status <> 'rejected'")),
        CheckConstraint(_in("status", REFUND_STATUSES), name="ck_claim_refunds_status"),
        CheckConstraint("amount_minor > 0", name="ck_claim_refunds_amount"),
        CheckConstraint("status <> 'paid' OR (paid_at IS NOT NULL AND bank_reference IS NOT NULL)",
                        name="ck_claim_refunds_paid"),
        CheckConstraint("status <> 'rejected' OR rejected_reason IS NOT NULL", name="ck_claim_refunds_rejected"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deal_claims.id", ondelete="RESTRICT", name="fk_claim_refunds_claim_id"), nullable=False
    )
    deal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("deals.id", ondelete="RESTRICT", name="fk_claim_refunds_deal_id"), nullable=False
    )
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    bank_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("bank_accounts.id", ondelete="RESTRICT", name="fk_claim_refunds_bank_account_id"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="requested")
    requested_by: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_claim_refunds_requested_by"), nullable=False
    )
    requested_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    paid_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL", name="fk_claim_refunds_paid_by"), nullable=True
    )
    bank_reference: Mapped[str | None] = mapped_column(String(60), nullable=True)
    rejected_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)


class RefundApproval(Base):
    __tablename__ = "refund_approvals"
    __table_args__ = (UniqueConstraint("refund_id", "admin_id", name="uq_refund_approvals_person"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    refund_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("claim_refunds.id", ondelete="RESTRICT", name="fk_refund_approvals_refund_id"), nullable=False
    )
    admin_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="RESTRICT", name="fk_refund_approvals_admin_id"), nullable=False
    )
    note: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, server_default=func.now())
