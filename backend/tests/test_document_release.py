"""Releasing the buyer's documents (M5 · S12, CX-120, A-087).

No path, admin included, sends the documents on uncleared funds; the check
runs at the request and again at the last approval. Two people approve,
neither the requester. Until then the buyer can't see its B/L or insurance."""
from __future__ import annotations

from sqlalchemy import select, update
from test_admin_accounts import _new_admin
from test_bank_pack_timeline import _shipped
from test_banking import MAP, _csv, _verified_buyer_account
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.models import Deal, PaymentMilestone

APPROVE = {"decision": "approve", "note": "Funds cleared on the statement of 2 Dec."}


async def _team(admin_client, make_client):
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")
    _, mgr = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr@cor1x.test")
    return fin, mgr


async def _buyer_pays(p, code, fin, mgr) -> None:
    await _verified_buyer_account(p, mgr)
    stmap = (await fin.post("/admin/statement-maps", json=MAP)).json()
    statement = _csv(("02/12/2026", "41580000.00", f"NEFT {code} LC", "50100123456789"))
    r = await fin.post("/admin/statements", data={"mapId": stmap["id"]}, files={"file": ("s.csv", statement, "text/csv")})
    assert r.json()["linesMatched"] == 1, r.text


async def test_nothing_is_released_on_uncleared_funds_by_anyone(parties, admin_client, make_client):
    p = parties
    code, logistics = await _shipped(p, admin_client, make_client)
    fin, mgr = await _team(admin_client, make_client)
    buyer = p["buyer_client"]

    # The buyer's title documents are withheld.
    kinds = {d["kind"] for d in (await buyer.get(f"/deals/{code}/shipping-documents")).json()["items"]}
    assert kinds == {"commercial_invoice", "packing_list"}
    assert (await buyer.get(f"/deals/{code}/timeline")).json()["blNumber"] is None
    bl_id = next(d["id"] for d in (await logistics.get(f"/admin/deals/{code}/shipment")).json()["documents"]
                 if d["kind"] == "bill_of_lading" and d["leg"] == "buyer")
    assert (await buyer.get(f"/deals/{code}/shipping-documents/{bl_id}/file")).status_code == 404

    # Every role that may ask is refused while the LC payment is open.
    for who in (fin, mgr, admin_client):
        r = await who.post(f"/admin/deals/{code}/document-release")
        assert r.status_code == 409 and "hasn't cleared" in r.json()["detail"]
    assert (await logistics.post(f"/admin/deals/{code}/document-release")).status_code == 403
    state = (await fin.get(f"/admin/deals/{code}/document-release")).json()
    assert state["release"] is None and state["unpaid"] == ["lc payment (INR 41,580,000.00)"]

    # Asked for on cleared funds, then the payment is undone: the last approval re-checks.
    await _buyer_pays(p, code, fin, mgr)
    rid = (await fin.post(f"/admin/deals/{code}/document-release")).json()["release"]["id"]
    await mgr.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)
    async with SessionLocal() as db:
        deal_id = await db.scalar(select(Deal.id).where(Deal.code == code))
        await db.execute(update(PaymentMilestone).where(PaymentMilestone.deal_id == deal_id, PaymentMilestone.leg == "buyer")
                         .values(status="open", cleared_at=None))
        await db.commit()
    r = await logistics.post(f"/admin/document-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.status_code == 409
    assert (await buyer.get(f"/deals/{code}/timeline")).json()["blNumber"] is None


async def test_two_people_release_and_then_the_buyer_has_its_documents(parties, admin_client, make_client):
    p = parties
    code, logistics = await _shipped(p, admin_client, make_client)
    fin, mgr = await _team(admin_client, make_client)
    await _buyer_pays(p, code, fin, mgr)

    rid = (await mgr.post(f"/admin/deals/{code}/document-release")).json()["release"]["id"]
    assert (await mgr.post(f"/admin/deals/{code}/document-release")).status_code == 409  # one at a time
    r = await mgr.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)
    assert r.status_code == 403 and "someone else" in r.json()["detail"]  # the requester
    assert (await fin.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)).status_code == 403  # no perm
    assert (await admin_client.post(f"/admin/document-releases/{rid}/finance-decision", json=APPROVE)).status_code == 200
    r = await admin_client.post(f"/admin/document-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.status_code == 403 and "Two different people" in r.json()["detail"]
    waiting = (await logistics.get("/admin/document-releases")).json()["items"]
    assert [w["id"] for w in waiting] == [rid]
    r = await logistics.post(f"/admin/document-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.status_code == 200 and r.json()["status"] == "sent" and r.json()["sentAt"]

    buyer = p["buyer_client"]
    kinds = {d["kind"] for d in (await buyer.get(f"/deals/{code}/shipping-documents")).json()["items"]}
    assert kinds == {"commercial_invoice", "packing_list", "bill_of_lading", "insurance"}
    assert (await buyer.get(f"/deals/{code}/timeline")).json()["blNumber"] == "MAEU245501001"
