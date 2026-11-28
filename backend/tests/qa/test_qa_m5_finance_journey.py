"""M5 finance journey (CX-123): one shipped deal taken from the bank
statement to CLOSED by finance through the console's API alone, with
logistics and the buyer doing only their own steps. Nothing here touches the
database: every number comes from a response, every step is a call a
person can make, and the console's overview is the to-do list.

    statement (one receipt matched, one stray credit set aside)
    → document release → LC payout → arrival, delivery, acceptance
    → retention payout → settlement → CLOSED, every queue empty
"""
from __future__ import annotations

from test_admin_accounts import _new_admin
from test_bank_pack_timeline import _shipped
from test_banking import BUYER_ACCOUNT, MAP, _csv
from test_payouts import SELLER_ACCOUNT
from test_quotes import parties  # noqa: F401  (fixture)

VERIFY = {"note": "Penny drop matched the holder name."}
OK = {"note": "Checked against the statement and the documents."}
APPROVE = {"decision": "approve", "note": "Buyer's LC payment cleared on the statement."}


async def _overview(fin) -> dict:
    r = await fin.get("/admin/finance/overview")
    assert r.status_code == 200, r.text
    return r.json()


async def _pay(fin, mgr, mgr2, due: dict, reference: str) -> None:
    r = await fin.post("/admin/payouts", json={"milestoneId": due["milestoneId"]})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert (await _overview(fin))["payoutsToApprove"] == 1
    for approver in (mgr, mgr2):
        assert (await approver.post(f"/admin/payouts/{pid}/approve", json=OK)).status_code == 200
    assert (await _overview(fin))["payoutsToRecord"] == 1
    r = await fin.post(f"/admin/payouts/{pid}/paid", json={"bankReference": reference})
    assert r.json()["status"] == "paid"


async def test_finance_takes_a_shipped_deal_to_closed_from_the_console(parties, admin_client, make_client):
    p = parties
    code, logistics = await _shipped(p, admin_client, make_client, seller_bl=True)
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")
    _, mgr = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr@cor1x.test")
    _, mgr2 = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr2@cor1x.test")

    # Set-up by the people who own it: no cooling-off for this run; both
    # companies add accounts; a finance manager verifies them.
    r = await admin_client.put("/admin/trade-settings/payout_cooling_off_hours", json={"value": "0"})
    assert r.status_code == 200, r.text
    for client, body in ((p["buyer_client"], BUYER_ACCOUNT), (p["seller_client"], SELLER_ACCOUNT)):
        acc = (await client.post("/me/bank-accounts", json=body)).json()
        assert (await mgr.post(f"/admin/bank-accounts/{acc['id']}/verify", json=VERIFY)).status_code == 200

    start = await _overview(fin)
    assert start["payoutsDue"] == [] and start["toSettle"] == []  # the buyer hasn't paid: nothing can go

    # 1. The statement: the buyer's LC payment matches itself; a stray credit is set aside.
    stmap = (await fin.post("/admin/statement-maps", json=MAP)).json()
    statement = _csv(("02/12/2026", "41580000.00", f"NEFT {code} LC", "50100123456789"),
                     ("02/12/2026", "1250.00", "Interest credit", ""))
    r = await fin.post("/admin/statements", data={"mapId": stmap["id"]}, files={"file": ("dec.csv", statement, "text/csv")})
    assert r.json()["linesMatched"] == 1
    assert (await _overview(fin))["unmatchedLines"] == 1
    (stray,) = (await fin.get("/admin/statement-lines/unmatched")).json()["items"]
    assert (await fin.post(f"/admin/statement-lines/{stray['id']}/set-aside", json={"note": "Bank interest, not a trade receipt."})).status_code == 200
    assert (await _overview(fin))["unmatchedLines"] == 0

    # 2. The buyer's documents go, on cleared funds, with two approvals.
    r = await fin.post(f"/admin/deals/{code}/document-release")
    rid = r.json()["release"]["id"]
    assert (await _overview(fin))["documentReleases"] == 1
    await mgr.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)
    r = await logistics.post(f"/admin/document-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.json()["status"] == "sent"

    # 3. The LC payout is now due; finance pays it.
    due = (await _overview(fin))["payoutsDue"]
    assert [(d["dealCode"], d["kind"]) for d in due] == [(code, "lc_payment")]
    await _pay(fin, mgr, mgr2, due[0], "UTR HDFC 77412")

    # 4. Logistics and the buyer finish the delivery.
    await logistics.post(f"/admin/deals/{code}/arrived", json={})
    await logistics.post(f"/admin/deals/{code}/delivered")
    assert (await p["buyer_client"].post(f"/deals/{code}/accept")).status_code == 200

    # 5. The retention falls due; settlement would still be refused until it's paid.
    o = await _overview(fin)
    assert [d["kind"] for d in o["payoutsDue"]] == ["retention"]
    assert o["toSettle"][0]["dealCode"] == code and o["toSettle"][0]["problems"]
    await _pay(fin, mgr, mgr2, o["payoutsDue"][0], "UTR HDFC 80115")

    # 6. Settle and close; the books net and every queue is empty.
    assert (await _overview(fin))["toSettle"] == [{"dealCode": code, "problems": []}]
    assert (await fin.post(f"/admin/deals/{code}/settle")).json()["status"] == "SETTLED"
    assert (await fin.post(f"/admin/deals/{code}/close")).json()["status"] == "CLOSED"
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    assert books["balanced"] is True
    end = await _overview(fin)
    assert {k: v for k, v in end.items() if k != "openAlerts"} == {
        "unmatchedLines": 0, "payoutsToApprove": 0, "payoutsToRecord": 0, "documentReleases": 0,
        "escrowReleases": 0, "payoutsDue": [], "toSettle": [],
    }
