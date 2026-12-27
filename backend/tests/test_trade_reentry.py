"""CX-090/094/095/097: two sessions and verification changes during an open trade."""
import asyncio

import pytest
from conftest import set_status
from sqlalchemy import func, select
from test_quotes import SHEET, _credit, _quote_body, parties  # noqa: F401
from test_rfq import _body, _buyer, _submitted

from app.core.db import SessionLocal
from app.models import BusinessStatus, CreditLedgerEntry, Deal, DealEvent, Rfq


@pytest.mark.parametrize("paid", [False, True], ids=["allowance", "credits"])
async def test_two_sessions_submit_one_draft_once(client, make_client, paid):
    email = "buyer@gulfgrain.ae"
    buyer = await _buyer(client, email)
    other = make_client()
    login = await other.post("/auth/login", json={"email": email, "password": "Sup3r-secret!"})
    assert login.status_code == 200 and login.json()["userId"] == buyer["userId"]
    if paid:
        for _ in range(10):
            await _submitted(client)
        await _credit(buyer["businessId"])
    before = (await client.get("/wallet")).json()
    price = (await client.get("/rfqs/submit-cost")).json()
    assert price["free"] is not paid
    draft = await client.post("/rfqs", json=await _body(client))
    path = "/rfqs/" + draft.json()["id"]
    results = await asyncio.gather(client.post(path + "/submit"), other.post(path + "/submit"))
    assert sorted(r.status_code for r in results) == [200, 409]
    accepted = next(r.json() for r in results if r.status_code == 200)
    assert (await client.get(path)).json()["dealCode"] == accepted["dealCode"]
    after = (await client.get("/wallet")).json()
    assert before["balance"] - after["balance"] == price["credits"]
    assert before["freeRfqs"]["remaining"] - after["freeRfqs"]["remaining"] == int(not paid)
    total = 11 if paid else 1
    async with SessionLocal() as db:
        for model in (Rfq, Deal, DealEvent):
            assert await db.scalar(select(func.count()).select_from(model)) == total
        assert await db.scalar(
            select(func.count()).select_from(CreditLedgerEntry).where(CreditLedgerEntry.entry_type == "RFQ_POST")
        ) == total


def _blocked(response):
    assert response.status_code == 403
    assert response.json()["code"] == "auth.forbidden"
    assert "verified" in response.json()["detail"]


@pytest.mark.parametrize("state", [BusinessStatus.pending_verification, BusinessStatus.rejected])
async def test_reverification_keeps_paid_reads_but_pauses_new_commitments(parties, admin_client, state):
    seller, buyer = parties["seller_client"], parties["buyer_client"]
    seller_id, buyer_id = parties["seller"]["userId"], parties["buyer"]["userId"]
    rfq = await _submitted(buyer)
    assert (await admin_client.post(f"/admin/rfqs/{rfq['id']}/confirm")).status_code == 200
    await _credit(parties["seller"]["businessId"])
    await _credit(parties["buyer"]["businessId"])
    match = f"/matched-rfqs/{rfq['id']}"
    await set_status(seller_id, state)
    _blocked(await seller.post(match + "/open"))
    assert (await seller.get("/wallet")).json()["balance"] == 20
    await set_status(seller_id, BusinessStatus.verified)
    opened = await seller.post(match + "/open")
    assert opened.status_code == 200
    payload = _quote_body(opened.json())
    await set_status(seller_id, state)
    assert (await seller.post(match + "/open")).status_code == 200
    assert (await seller.get("/wallet")).json()["balance"] == 19
    _blocked(await seller.put(match + "/quote", json=payload))
    assert (await seller.get(match + "/quote")).status_code == 404
    await set_status(seller_id, BusinessStatus.verified)
    quote = (await seller.put(match + "/quote", json=payload)).json()
    sheet = (await admin_client.put(f"/admin/quotes/{quote['id']}/cost-sheet", json=SHEET)).json()
    offer = (await admin_client.post(f"/admin/cost-sheets/{sheet['id']}/publish", json={})).json()
    unlock = f"/offers/{offer['id']}/unlock"
    await set_status(buyer_id, state)
    _blocked(await buyer.post(unlock))
    assert (await buyer.get("/wallet")).json()["balance"] == 20
    await set_status(buyer_id, BusinessStatus.verified)
    assert (await buyer.post(unlock)).status_code == 200
    await set_status(buyer_id, state)
    assert (await buyer.post(unlock)).json()["unlocked"] is True
    assert (await buyer.get("/wallet")).json()["balance"] == 18
    choose = f"/deals/{rfq['dealCode']}/choose"
    _blocked(await buyer.post(choose, json={"offerId": offer["id"]}))
    await set_status(buyer_id, BusinessStatus.verified)
    chosen = await buyer.post(choose, json={"offerId": offer["id"]})
    assert chosen.json()["dealStatus"] == "NEGOTIATING"
