"""/admin/… — seller payouts as finance works them (CX-121) and the finance
console's overview (CX-123); A-087."""
from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.core.crypto import mask
from app.core.security import parse_uuid
from app.models.banking import BankAccount
from app.models.deal import Deal
from app.models.payment import PaymentMilestone, SellerPayout
from app.modules.admin import service as audit
from app.modules.admin.deps import CanApprovePayouts, CanRequestPayouts, CanViewFinance
from app.modules.auth.deps import DbSession
from app.modules.negotiation import service as deals
from app.modules.payments import console, payouts
from app.modules.payments.schemas import (
    DuePayoutOut,
    FinanceOverviewOut,
    PayableOut,
    PayoutApprovalOut,
    PayoutNoteIn,
    PayoutOut,
    PayoutPaidIn,
    PayoutRequestIn,
    ToSettleOut,
)
from app.shared.schemas import ItemList, item_list

router = APIRouter()


async def _out(db, p: SellerPayout, deal: Deal) -> PayoutOut:
    milestone = await db.get(PaymentMilestone, p.milestone_id)
    account = await db.get(BankAccount, p.bank_account_id)
    return PayoutOut(
        id=str(p.id), deal_code=deal.code, milestone_kind=milestone.kind, amount_minor=p.amount_minor,
        currency=p.currency, account_masked=mask(account.account_last4), status=p.status, requested_by=str(p.requested_by),
        requested_at=p.requested_at, approved_at=p.approved_at, paid_at=p.paid_at, bank_reference=p.bank_reference,
        rejected_reason=p.rejected_reason,
        approvals=[PayoutApprovalOut(admin_id=str(a.admin_id), note=a.note, created_at=a.created_at)
                   for a in await payouts.approvals_of(db, p.id)],
    )


@router.get("/deals/{code}/payables", response_model=ItemList[PayableOut], response_model_by_alias=True)
async def deal_payables(code: str, _: CanViewFinance, db: DbSession) -> ItemList[PayableOut]:
    """Each seller payment, what stops it being paid now, and its payout."""
    deal = await deals.deal_by_code(db, code)
    return item_list([
        PayableOut(milestone_id=str(x.milestone.id), sequence=x.milestone.sequence, kind=x.milestone.kind,
                   amount_minor=x.milestone.payable_minor, currency=x.milestone.currency,
                   due_event=x.milestone.due_event, status=x.milestone.status, blockers=x.blockers,
                   payout=await _out(db, x.payout, deal) if x.payout else None)
        for x in await payouts.payables(db, deal)
    ])


@router.get("/payouts", response_model=ItemList[PayoutOut], response_model_by_alias=True)
async def payout_queue(_: CanViewFinance, db: DbSession,
                       status: str = Query("requested", pattern="^(requested|approved)$")) -> ItemList[PayoutOut]:
    """Payouts waiting for approval, or approved and waiting to be recorded as paid."""
    rows = await db.execute(select(SellerPayout, Deal).join(Deal, Deal.id == SellerPayout.deal_id)
                            .where(SellerPayout.status == status).order_by(SellerPayout.requested_at))
    return item_list([await _out(db, p, d) for p, d in rows.all()])


@router.post("/payouts", response_model=PayoutOut, response_model_by_alias=True, status_code=201)
async def request_payout(payload: PayoutRequestIn, admin: CanRequestPayouts, db: DbSession) -> PayoutOut:
    """Finance asks; refused with every reason that stops it."""
    payout, deal = await payouts.request(db, admin.id, parse_uuid(payload.milestone_id))
    audit.record_action(db, admin=admin, action="payout.requested", target_type="seller_payout", target_id=payout.id,
                        details={"deal": deal.code, "amount_minor": payout.amount_minor, "currency": payout.currency})
    await db.commit()
    return await _out(db, payout, deal)


@router.post("/payouts/{payout_id}/approve", response_model=PayoutOut, response_model_by_alias=True)
async def approve_payout(payout_id: str, payload: PayoutNoteIn, admin: CanApprovePayouts, db: DbSession) -> PayoutOut:
    """One of two approvals, never the maker's; the second re-runs every check."""
    payout, deal = await payouts.approve(db, admin.id, parse_uuid(payout_id), payload.note)
    audit.record_action(db, admin=admin, action="payout.approved", target_type="seller_payout", target_id=payout.id,
                        reason=payload.note, details={"deal": deal.code, "status": payout.status})
    await db.commit()
    return await _out(db, payout, deal)


@router.post("/payouts/{payout_id}/reject", response_model=PayoutOut, response_model_by_alias=True)
async def reject_payout(payout_id: str, payload: PayoutNoteIn, admin: CanApprovePayouts, db: DbSession) -> PayoutOut:
    payout, deal = await payouts.reject(db, admin.id, parse_uuid(payout_id), payload.note)
    audit.record_action(db, admin=admin, action="payout.rejected", target_type="seller_payout", target_id=payout.id,
                        reason=payload.note, details={"deal": deal.code})
    await db.commit()
    return await _out(db, payout, deal)


@router.post("/payouts/{payout_id}/paid", response_model=PayoutOut, response_model_by_alias=True)
async def record_payout_paid(payout_id: str, payload: PayoutPaidIn, admin: CanRequestPayouts, db: DbSession) -> PayoutOut:
    """The bank's reference for the transfer: posts the ledger and closes the milestone."""
    payout, deal = await payouts.record_paid(db, admin.id, parse_uuid(payout_id), payload.bank_reference)
    audit.record_action(db, admin=admin, action="payout.paid", target_type="seller_payout", target_id=payout.id,
                        details={"deal": deal.code, "bank_reference": payout.bank_reference})
    await db.commit()
    return await _out(db, payout, deal)


@router.get("/finance/overview", response_model=FinanceOverviewOut, response_model_by_alias=True)
async def finance_overview(_: CanViewFinance, db: DbSession) -> FinanceOverviewOut:
    """What is waiting for finance anywhere, and the payouts and settlements that can go now (CX-123)."""
    o = await console.overview(db)
    return FinanceOverviewOut(
        unmatched_lines=o.unmatched_lines, payouts_to_approve=o.payouts_to_approve,
        payouts_to_record=o.payouts_to_record, document_releases=o.document_releases,
        escrow_releases=o.escrow_releases, open_alerts=o.open_alerts,
        payouts_due=[DuePayoutOut(deal_code=d.deal_code, milestone_id=d.milestone_id, kind=d.kind,
                                  amount_minor=d.amount_minor, currency=d.currency) for d in o.payouts_due],
        to_settle=[ToSettleOut(deal_code=t.deal_code, problems=t.problems) for t in o.to_settle],
    )
