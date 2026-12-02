"""M6 aftercare journey (CX-124–CX-128): a shipped deal whose buyer finds a
quality problem, taken through the claim, the refund and the seller's
offset to CLOSED, then rated by both sides; a direct approach reported and
confirmed; the retained sample released; the calendar worked. Every step is
an API call a person makes, except the hourly job, which is called as cron
calls it.

    statement → document release → LC payout → arrival, delivery
    → claim with evidence → review → child claim on the seller → offer, turned
      down, offered again, accepted → retention reduced by the recovery
    → refund (maker + two) → retention payout → settle → close job
    → ratings → direct-approach report confirmed → retained sample destroyed
    → a bank report added and done on the calendar
"""
from __future__ import annotations

from conftest import png_bytes
from test_admin_accounts import _new_admin
from test_bank_pack_timeline import _shipped
from test_banking import BUYER_ACCOUNT, MAP, _csv
from test_payouts import SELLER_ACCOUNT
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.modules.execution import acceptance

VERIFY = {"note": "Penny drop matched the holder name."}
OK = {"note": "Checked against the statement and the documents."}
APPROVE = {"decision": "approve", "note": "Buyer's LC payment cleared on the statement."}
RETENTION = 3_600_000_00
RECOVERY = 400_000_00


async def _overview(fin) -> dict:
    return (await fin.get("/admin/finance/overview")).json()


async def _pay(fin, mgr, mgr2, due: dict, reference: str) -> dict:
    r = await fin.post("/admin/payouts", json={"milestoneId": due["milestoneId"]})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    for approver in (mgr, mgr2):
        assert (await approver.post(f"/admin/payouts/{pid}/approve", json=OK)).status_code == 200
    r = await fin.post(f"/admin/payouts/{pid}/paid", json={"bankReference": reference})
    assert r.json()["status"] == "paid"
    return r.json()


async def test_a_claimed_deal_is_refunded_offset_closed_and_rated(parties, admin_client, make_client):
    p = parties
    buyer, seller = p["buyer_client"], p["seller_client"]
    code, logistics = await _shipped(p, admin_client, make_client, seller_bl=True)
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")
    _, mgr = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr@cor1x.test")
    _, mgr2 = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr2@cor1x.test")
    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    _, deskmgr = await _new_admin(admin_client, make_client, role="desk_manager", email="deskmgr@cor1x.test")

    assert (await admin_client.put("/admin/trade-settings/payout_cooling_off_hours", json={"value": "0"})).status_code == 200
    for client, body in ((buyer, BUYER_ACCOUNT), (seller, SELLER_ACCOUNT)):
        acc = (await client.post("/me/bank-accounts", json=body)).json()
        assert (await mgr.post(f"/admin/bank-accounts/{acc['id']}/verify", json=VERIFY)).status_code == 200

    # Money in, documents out, the LC payout made (as in M5).
    stmap = (await fin.post("/admin/statement-maps", json=MAP)).json()
    statement = _csv(("02/12/2026", "41580000.00", f"NEFT {code} LC", "50100123456789"))
    await fin.post("/admin/statements", data={"mapId": stmap["id"]}, files={"file": ("dec.csv", statement, "text/csv")})
    rid = (await fin.post(f"/admin/deals/{code}/document-release")).json()["release"]["id"]
    await mgr.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)
    await logistics.post(f"/admin/document-releases/{rid}/logistics-decision", json=APPROVE)
    await _pay(fin, mgr, mgr2, (await _overview(fin))["payoutsDue"][0], "UTR HDFC 77412")
    await logistics.post(f"/admin/deals/{code}/arrived", json={})
    await logistics.post(f"/admin/deals/{code}/delivered")

    # 1. The buyer claims, with a photo; the deal is disputed and the retention held.
    r = await buyer.post(f"/deals/{code}/claims", json={
        "reason": "Broken grain at 8 % against a 5 % limit in two of the eight containers.", "amountMinor": 600_000_00})
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    r = await buyer.post(f"/deals/{code}/claim/evidence", data={"kind": "photo"},
                         files={"file": ("hold.png", png_bytes(), "image/png")})
    assert r.status_code == 201
    assert (await _overview(fin))["payoutsDue"] == []  # the claim holds the retention
    assert (await seller.get(f"/deals/{code}/claim")).status_code == 404

    # 2. The desk works the ladder: review, a recovery from the seller, an offer.
    url = f"/admin/claims/{claim_id}"
    await desk.post(f"{url}/review", json={"note": "Matches the inspection's moisture readings."})
    r = await desk.post(f"{url}/children", json={"against": "seller", "recoverableMinor": RECOVERY, "currency": "INR",
                                                 "note": "Quality warranty, clause 8 of the purchase contract."})
    assert r.status_code == 201
    offer = {"amountMinor": 350_000_00, "note": "Sorting cost for two containers."}
    assert (await desk.post(f"{url}/offer", json=offer)).json()["status"] == "offer"
    assert (await buyer.post(f"/deals/{code}/claim/reject-offer", json={"note": "Doesn't cover the re-bagging."})).json()["status"] == "review"
    offer = {"amountMinor": 400_000_00, "note": "Sorting and re-bagging for two containers."}
    await desk.post(f"{url}/offer", json=offer)
    r = await buyer.post(f"/deals/{code}/claim/accept-offer")
    assert r.json()["status"] == "settled" and r.json()["settledMinor"] == 400_000_00

    # 3. The recovery comes off the seller's retention; the refund goes to the buyer.
    due = (await _overview(fin))["payoutsDue"]
    assert [(d["kind"], d["amountMinor"]) for d in due] == [("retention", RETENTION - RECOVERY)]
    r = await fin.post(f"{url}/refund")
    assert r.status_code == 201, r.text
    refund = r.json()["id"]
    assert (await fin.post(f"/admin/refunds/{refund}/approve", json=OK)).status_code == 403  # the maker never approves
    for approver in (mgr, mgr2):
        await approver.post(f"/admin/refunds/{refund}/approve", json=OK)
    assert (await fin.post(f"/admin/refunds/{refund}/paid", json={"bankReference": "UTR HDFC 90311"})).json()["status"] == "paid"
    assert (await buyer.get(f"/deals/{code}/claim")).json()["refund"]["status"] == "paid"
    paid = await _pay(fin, mgr, mgr2, due[0], "UTR HDFC 90420")
    assert paid["amountMinor"] == RETENTION - RECOVERY

    # 4. Settle; the hourly job closes it; the books net to zero, the reserve too.
    assert (await fin.post(f"/admin/deals/{code}/settle")).json()["status"] == "SETTLED"
    async with SessionLocal() as db:
        assert await acceptance.close_due(db) == (1, 0)
        await db.commit()
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    assert books["balanced"] is True
    for leg in books["legs"]:
        for account in ("buyer_receivable", "seller_payable", "claim_reserve"):
            assert all(v == 0 for v in leg["balances"].get(account, {}).values()), (leg["leg"], account)

    # 5. Both sides rate each other.
    assert (await buyer.put(f"/deals/{code}/rating", json={"score": 3, "comment": "Fair settlement of the claim."})).status_code == 200
    assert (await seller.put(f"/deals/{code}/rating", json={"score": 4})).status_code == 200

    # 6. The seller reports a direct approach; a desk manager confirms it.
    r = await seller.post(f"/deals/{code}/approach-reports", json={
        "description": "The buyer's purchasing head called asking to book the next lot directly, off the platform."})
    assert r.status_code == 201
    report = r.json()["id"]
    assert (await desk.post(f"/admin/approach-reports/{report}/confirm", json={"note": "Call log shared by the seller."})).status_code == 403
    r = await deskmgr.post(f"/admin/approach-reports/{report}/confirm", json={"note": "Call log shared by the seller."})
    assert r.json()["status"] == "confirmed" and r.json()["reportedFlagged"] and r.json()["credited"] == 5
    assert (await seller.get("/me/approach-reports")).json()["items"][0]["credited"] == 5

    # 7. The hub's retained sample half is destroyed now the deal is closed.
    held = (await desk.get("/admin/samples/retained")).json()["items"]
    mine = [s for s in held if s["dealCode"] == code]
    assert mine, "the deal's negotiation sample should be held at the hub"
    for s in mine:
        r = await desk.post(f"/admin/samples/{s['id']}/retained",
                            json={"disposition": "destroy", "note": "Destroyed at the hub, witnessed by two staff."})
        assert r.json()["retainedDisposition"] == "destroy"

    # 8. The calendar: a bank report added and done; it rolls to next quarter.
    r = await mgr.post("/admin/obligations", json={"kind": "bank_report", "subject": "Quarterly merchanting return to the AD bank",
                                                   "dueOn": "2026-12-31", "ownerRole": "finance", "recurrence": "quarterly"})
    assert r.status_code == 201
    r = await mgr.post(f"/admin/obligations/{r.json()['id']}/done", json={"note": "Filed; AD bank reference MT-4471."})
    assert r.json()["status"] == "done"
    upcoming = [o for o in (await fin.get("/admin/obligations?scope=open")).json()["items"] if o["kind"] == "bank_report"]
    assert [o["dueOn"] for o in upcoming] == ["2027-03-31"]
