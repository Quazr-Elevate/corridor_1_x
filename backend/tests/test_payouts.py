"""Seller payouts (M5 · S12, CX-121, A-087).

Paid only from money the buyer has paid, to the seller's verified account
past its cooling-off and unchanged since the request, with the seller's
documents complete and no open claim; the maker never approves, two others
do; recording the bank reference posts the ledger."""
from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import select, update
from test_admin_accounts import _new_admin
from test_bank_pack_timeline import _shipped
from test_banking import BUYER_ACCOUNT
from test_document_release import _buyer_pays
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models import BankAccount, Deal, MerchantingClock

SELLER_ACCOUNT = {**BUYER_ACCOUNT, "bankName": "ICICI Bank", "routingCode": "ICIC0000456",
                  "accountNumber": "000405112233", "holderName": "Seller Mills Pvt Ltd"}
LC_PAYOUT = 32_400_000_00  # 90 % of the ₹3,60,00,000 purchase value; 10 % is retention
OK = {"note": "Buyer's LC payment cleared; seller's pack complete."}


async def _team(admin_client, make_client):
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")
    _, mgr = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr@cor1x.test")
    _, mgr2 = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr2@cor1x.test")
    return fin, mgr, mgr2


async def _seller_account(p, mgr, *, cooled: bool = True) -> str:
    acc = (await p["seller_client"].post("/me/bank-accounts", json=SELLER_ACCOUNT)).json()
    r = await mgr.post(f"/admin/bank-accounts/{acc['id']}/verify", json={"note": "Penny drop matched the holder name."})
    assert r.status_code == 200, r.text
    if cooled:
        async with SessionLocal() as db:
            await db.execute(update(BankAccount).where(BankAccount.id == uuid.UUID(acc["id"]))
                             .values(cooling_off_until=utcnow() - timedelta(hours=1)))
            await db.commit()
    return acc["id"]


async def _payables(fin, code) -> dict:
    return {x["kind"]: x for x in (await fin.get(f"/admin/deals/{code}/payables")).json()["items"]}


async def test_a_payout_waits_for_the_buyer_and_two_approvers(parties, admin_client, make_client):
    p = parties
    code, _ = await _shipped(p, admin_client, make_client, seller_bl=True)
    fin, mgr, mgr2 = await _team(admin_client, make_client)
    await _seller_account(p, mgr, cooled=False)

    lc = (await _payables(fin, code))["lc_payment"]
    assert any("hasn't paid" in b for b in lc["blockers"]) and any("cooling-off" in b for b in lc["blockers"])
    r = await fin.post("/admin/payouts", json={"milestoneId": lc["milestoneId"]})
    assert r.status_code == 409 and "hasn't paid" in r.json()["detail"]

    await _buyer_pays(p, code, fin, mgr)
    async with SessionLocal() as db:
        await db.execute(update(BankAccount).values(cooling_off_until=utcnow() - timedelta(hours=1)))
        await db.commit()
    assert (await _payables(fin, code))["lc_payment"]["blockers"] == []
    r = await fin.post("/admin/payouts", json={"milestoneId": lc["milestoneId"]})
    assert r.status_code == 201, r.text
    payout = r.json()
    assert (payout["amountMinor"], payout["accountMasked"], payout["status"]) == (LC_PAYOUT, "••••2233", "requested")
    assert (await fin.post("/admin/payouts", json={"milestoneId": lc["milestoneId"]})).status_code == 409

    url = f"/admin/payouts/{payout['id']}"
    assert (await fin.post(f"{url}/approve", json=OK)).status_code == 403  # finance can't approve
    assert (await mgr.post(f"{url}/approve", json=OK)).json()["status"] == "requested"  # one isn't enough
    assert (await mgr.post(f"{url}/approve", json=OK)).status_code == 409  # nor the same one twice
    assert (await fin.post(f"{url}/paid", json={"bankReference": "UTR-1"})).status_code == 409  # not approved yet
    r = await mgr2.post(f"{url}/approve", json=OK)
    assert r.json()["status"] == "approved" and len(r.json()["approvals"]) == 2

    r = await fin.post(f"{url}/paid", json={"bankReference": "UTR HDFC 2026-12-03 77412"})
    assert r.status_code == 200 and r.json()["status"] == "paid"
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    seller = {l["leg"]: l["balances"] for l in books["legs"]}["seller"]
    assert seller["seller_payable"]["INR"] == -(36_000_000_00 - LC_PAYOUT) and books["balanced"]
    assert (await _payables(fin, code))["lc_payment"]["status"] == "paid"
    async with SessionLocal() as db:
        deal_id = await db.scalar(select(Deal.id).where(Deal.code == code))
        assert await db.scalar(select(MerchantingClock.kind).where(MerchantingClock.deal_id == deal_id,
                                                                   MerchantingClock.kind == "outlay")) == "outlay"

    # The retention waits for acceptance.
    retention = (await _payables(fin, code))["retention"]
    assert any("accepted" in b for b in retention["blockers"])


async def test_the_maker_never_approves_and_a_changed_account_stops_it(parties, admin_client, make_client):
    p = parties
    code, _ = await _shipped(p, admin_client, make_client, seller_bl=True)
    fin, mgr, mgr2 = await _team(admin_client, make_client)
    await _seller_account(p, mgr)
    await _buyer_pays(p, code, fin, mgr)
    lc = (await _payables(fin, code))["lc_payment"]

    payout = (await mgr.post("/admin/payouts", json={"milestoneId": lc["milestoneId"]})).json()  # a manager as maker
    r = await mgr.post(f"/admin/payouts/{payout['id']}/approve", json=OK)
    assert r.status_code == 403 and "two other people" in r.json()["detail"]
    assert (await mgr2.post(f"/admin/payouts/{payout['id']}/approve", json=OK)).json()["status"] == "requested"

    # The seller replaces its account: the second approval refuses.
    await p["seller_client"].post("/me/bank-accounts", json={**SELLER_ACCOUNT, "accountNumber": "000405999888"})
    r = await admin_client.post(f"/admin/payouts/{payout['id']}/approve", json=OK)
    assert r.status_code == 409 and "verified INR bank account" in r.json()["detail"]
    r = await mgr2.post(f"/admin/payouts/{payout['id']}/reject", json={"note": "Account changed; re-verify first."})
    assert r.json()["status"] == "rejected"


async def test_an_open_claim_holds_every_unpaid_payout(parties, admin_client, make_client):
    p = parties
    code, _ = await _shipped(p, admin_client, make_client, seller_bl=True)
    fin, mgr, _ = await _team(admin_client, make_client)
    await _seller_account(p, mgr)
    await _buyer_pays(p, code, fin, mgr)
    async with SessionLocal() as db:
        await db.execute(update(Deal).where(Deal.code == code).values(status="DISPUTED"))
        await db.commit()
    lc = (await _payables(fin, code))["lc_payment"]
    assert any("open claim" in b for b in lc["blockers"])
    assert (await fin.post("/admin/payouts", json={"milestoneId": lc["milestoneId"]})).status_code == 409
