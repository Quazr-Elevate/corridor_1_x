"""From contract to production (M5 · S11, CX-115, A-086).

The deal moves to ADVANCE_PAID once nothing the seller needs is unpaid,
and to IN_PRODUCTION when logistics says so. A ready date past the purchase
contract's latest shipment date flags the shipment and starts the
force-majeure notice clock; a notice that never comes is recorded."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from test_admin_accounts import _new_admin
from test_banking import _contracted
from test_escrow import _deposit_received, _escrow_deal, _team
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models import Deal, DealEvent
from app.modules.execution import production

LATE = "2027-03-20"  # the purchase contract's last shipment date is 15 March 2027


async def _status(code: str) -> str:
    async with SessionLocal() as db:
        return await db.scalar(select(Deal.status).where(Deal.code == code))


async def _actions(code: str) -> list[str]:
    async with SessionLocal() as db:
        deal_id = await db.scalar(select(Deal.id).where(Deal.code == code))
        return list(await db.scalars(select(DealEvent.action).where(DealEvent.deal_id == deal_id)))


async def test_the_deal_waits_for_the_advance_then_logistics_starts_production(parties, admin_client, make_client):
    p = parties
    code = await _escrow_deal(p, admin_client, make_client)  # the deposit gates production
    assert await _status(code) == "CONTRACTED"
    fin, mgr, logistics = await _team(admin_client, make_client)
    await _deposit_received(p, code, fin, mgr)
    assert await _status(code) == "ADVANCE_PAID"

    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    note = {"note": "Seller's mill confirmed the first lot is milling."}
    assert (await desk.post(f"/admin/deals/{code}/production-started", json=note)).status_code == 403
    assert (await desk.get(f"/admin/deals/{code}/production")).status_code == 200  # the desk reads
    r = await logistics.post(f"/admin/deals/{code}/production-started", json=note)
    assert r.status_code == 200 and r.json()["dealStatus"] == "IN_PRODUCTION"
    assert (await logistics.post(f"/admin/deals/{code}/production-started", json=note)).status_code == 409


async def test_a_late_ready_date_starts_the_notice_clock(parties, admin_client, make_client):
    p = parties
    code = await _contracted(p, admin_client, make_client)  # LC: straight to ADVANCE_PAID
    assert await _status(code) == "ADVANCE_PAID"
    seller, buyer = p["seller_client"], p["buyer_client"]

    # Only the seller has a production view.
    assert (await buyer.get(f"/deals/{code}/production")).status_code == 404
    r = await buyer.post(f"/deals/{code}/production-updates", json={"readyDate": "2027-02-20", "note": "On track."})
    assert r.status_code == 404

    r = await seller.post(f"/deals/{code}/production-updates", json={"readyDate": "2027-02-20", "note": "Milling started."})
    assert r.status_code == 201 and r.json()["risk"] is None and r.json()["latestShipment"] == "2027-03-15"
    r = await seller.post(f"/deals/{code}/production-updates",
                          json={"readyDate": "2027-02-20", "note": "Call me on +91 98765 43210 to discuss."})
    assert r.status_code == 400  # contact details don't go through

    r = await seller.post(f"/deals/{code}/production-updates", json={"readyDate": LATE, "note": "Monsoon delayed drying."})
    risk = r.json()["risk"]
    assert risk["readyDate"] == LATE and risk["latestShipment"] == "2027-03-15" and risk["noticeFiledAt"] is None
    assert "shipment_at_risk" in await _actions(code)

    # Nothing comes within the window: recorded once, as evidence.
    async with SessionLocal() as db:
        assert await production.record_missed_notices(db, utcnow() + timedelta(days=6)) == 0
        assert await production.record_missed_notices(db, utcnow() + timedelta(days=8)) == 1
        assert await production.record_missed_notices(db, utcnow() + timedelta(days=9)) == 0
        await db.commit()
    assert "fm_notice_absent" in await _actions(code)

    # A late notice is still taken; the miss stays on record.
    r = await seller.post(f"/deals/{code}/force-majeure-notice",
                          json={"reason": "Unseasonal rain in Karnal stopped drying for 12 days."})
    risk = r.json()["risk"]
    assert risk["noticeFiledAt"] and risk["noticeMissedAt"]
    assert (await seller.post(f"/deals/{code}/force-majeure-notice", json={"reason": "Again, the same rain."})).status_code == 409
    desk_view = (await admin_client.get(f"/admin/deals/{code}/production")).json()
    assert desk_view["risk"]["noticeReason"].startswith("Unseasonal") and len(desk_view["updates"]) == 2

    # Back inside the window: the risk ends.
    r = await seller.post(f"/deals/{code}/production-updates", json={"readyDate": "2027-03-10", "note": "Dryers fixed."})
    assert r.json()["risk"] is None
    r = await seller.post(f"/deals/{code}/force-majeure-notice", json={"reason": "Nothing at risk any more."})
    assert r.status_code == 409
