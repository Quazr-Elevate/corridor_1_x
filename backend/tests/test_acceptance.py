"""From arrival to close (M5 · S12, CX-122, A-087).

The claim window runs from arrival; only the buyer's own user accepts or
claims; a claim holds payouts until it is resolved; an expired window
accepts the goods; settlement leaves the deal ACCEPTED, with a finance
alert, until every payment is made and the books net."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select, update
from test_admin_accounts import _new_admin
from test_bank_pack_timeline import _shipped
from test_document_release import _buyer_pays
from test_payouts import OK, _payables, _seller_account, _team
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import ensure_aware, utcnow
from app.models import Deal, FinanceAlert, Shipment
from app.modules.execution import acceptance


async def _paid_out(fin, mgr, mgr2, code, kind) -> None:
    milestone = (await _payables(fin, code))[kind]
    r = await fin.post("/admin/payouts", json={"milestoneId": milestone["milestoneId"]})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    await mgr.post(f"/admin/payouts/{pid}/approve", json=OK)
    await mgr2.post(f"/admin/payouts/{pid}/approve", json=OK)
    assert (await fin.post(f"/admin/payouts/{pid}/paid", json={"bankReference": f"UTR-{kind}"})).json()["status"] == "paid"


async def _arrived(p, admin_client, make_client):
    code, logistics = await _shipped(p, admin_client, make_client, seller_bl=True)
    fin, mgr, mgr2 = await _team(admin_client, make_client)
    await _seller_account(p, mgr)
    await _buyer_pays(p, code, fin, mgr)
    r = await logistics.post(f"/admin/deals/{code}/arrived", json={})
    assert r.status_code == 200 and r.json()["status"] == "ARRIVED", r.text
    return code, logistics, fin, mgr, mgr2


async def test_accept_settle_and_close_only_when_the_books_net(parties, admin_client, make_client):
    p = parties
    code, logistics, fin, mgr, mgr2 = await _arrived(p, admin_client, make_client)
    desk = (await logistics.get(f"/admin/deals/{code}/acceptance")).json()
    window = ensure_aware(datetime.fromisoformat(desk["claimWindowEndsAt"]))
    assert 29 <= (window - utcnow()).days <= 30  # the sales contract's 30 days, from arrival

    buyer, seller = p["buyer_client"], p["seller_client"]
    assert (await seller.post(f"/deals/{code}/accept")).status_code == 404  # only the buyer
    assert (await seller.get(f"/deals/{code}/acceptance")).status_code == 404
    assert (await buyer.post(f"/deals/{code}/accept")).status_code == 409  # not delivered yet
    await logistics.post(f"/admin/deals/{code}/delivered")
    view = (await buyer.get(f"/deals/{code}/acceptance")).json()
    assert view["canAccept"] and view["canClaim"]
    r = await buyer.post(f"/deals/{code}/accept")
    assert r.status_code == 200 and r.json()["status"] == "ACCEPTED"

    # Nothing paid to the seller yet: settlement is refused and finance is told.
    r = await fin.post(f"/admin/deals/{code}/settle")
    assert r.status_code == 200 and r.json()["settled"] is False and r.json()["status"] == "ACCEPTED"
    assert any("seller payable" in x for x in r.json()["problems"])
    async with SessionLocal() as db:
        assert await db.scalar(select(FinanceAlert.kind).where(FinanceAlert.kind == "settlement_blocked"))
    assert (await logistics.post(f"/admin/deals/{code}/settle")).status_code == 403

    await _paid_out(fin, mgr, mgr2, code, "lc_payment")
    await _paid_out(fin, mgr, mgr2, code, "retention")  # allowed now the goods are accepted
    r = await fin.post(f"/admin/deals/{code}/settle")
    assert r.json() == {"dealCode": code, "status": "SETTLED", "settled": True, "problems": []}
    assert (await fin.post(f"/admin/deals/{code}/close")).json()["status"] == "CLOSED"


async def test_a_claim_disputes_the_deal_until_it_is_resolved(parties, admin_client, make_client):
    """The ladder itself is in test_claims.py; here, only what a claim does to the deal."""
    p = parties
    code, logistics, fin, mgr, mgr2 = await _arrived(p, admin_client, make_client)
    buyer = p["buyer_client"]
    r = await buyer.post(f"/deals/{code}/claims", json={
        "reason": "Call me on +91 98765 43210 about the broken grain.", "amountMinor": 100_000})
    assert r.status_code == 400  # no contact details
    claim = {"reason": "Broken grain at 9 % against a 5 % limit in three of the eight containers.",
             "amountMinor": 100_000}
    r = await buyer.post(f"/deals/{code}/claims", json=claim)
    assert r.status_code == 201 and r.json()["status"] == "raised", r.text
    view = (await buyer.get(f"/deals/{code}/acceptance")).json()
    assert view["status"] == "DISPUTED" and view["claimOpen"]
    assert (await buyer.post(f"/deals/{code}/claims", json=claim)).status_code == 409
    assert any("open claim" in b for b in (await _payables(fin, code))["lc_payment"]["blockers"])

    r = await buyer.post(f"/deals/{code}/claim/withdraw")
    assert r.status_code == 200 and r.json()["status"] == "withdrawn"
    assert (await buyer.get(f"/deals/{code}/acceptance")).json()["status"] == "ACCEPTED"


async def test_the_window_closes_claims_and_accepts_delivered_goods(parties, admin_client, make_client):
    p = parties
    code, logistics, *_ = await _arrived(p, admin_client, make_client)
    await logistics.post(f"/admin/deals/{code}/delivered")
    async with SessionLocal() as db:
        deal_id = await db.scalar(select(Deal.id).where(Deal.code == code))
        await db.execute(update(Shipment).where(Shipment.deal_id == deal_id)
                         .values(claim_window_ends_at=utcnow() - timedelta(minutes=1)))
        await db.commit()
    r = await p["buyer_client"].post(f"/deals/{code}/claims", json={"reason": "Late claim about moisture levels.",
                                                                   "amountMinor": 10_000})
    assert r.status_code == 409 and "closed" in r.json()["detail"]
    async with SessionLocal() as db:
        assert await acceptance.accept_expired(db) == 1
        await db.commit()
        assert await db.scalar(select(Deal.status).where(Deal.id == deal_id)) == "ACCEPTED"
