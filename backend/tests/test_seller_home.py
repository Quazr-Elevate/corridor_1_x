"""CX-193: the seller's free overview, deadlines and own contract leg."""
import uuid
from datetime import timedelta

from sqlalchemy import select, update
from test_bank_pack_timeline import _shipped
from test_quotes import _opened, _quote_body, parties  # noqa: F401
from test_rfq import _submitted
from test_samples import _requested

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models.contract import DealDocument
from app.models.product import Product
from app.models.rfq import Rfq, RfqMatch

HOME = "/me/seller-home"


async def test_seller_home_requires_session_and_bounds_collections(parties):
    buyer = parties["buyer_client"]
    assert (await buyer.get(HOME + "?period=forever")).status_code == 422
    assert (await buyer.get(HOME + "/items?group=due&limit=101")).status_code == 422
    assert (await buyer.get(HOME + "/items?group=unknown")).status_code == 422


async def test_home_rejects_anonymous(client):
    assert (await client.get(HOME)).status_code == 401
    assert (await client.get(HOME + "/items?group=due")).status_code == 401


async def test_matching_deadlines_are_free_and_expiry_does_not_write(parties, admin_client):
    seller, buyer = parties["seller_client"], parties["buyer_client"]
    rfq = await _submitted(buyer)
    path = HOME + "/items?group=due"
    assert (await seller.get(HOME)).json()["queues"]["matches"]["total"] == 0
    assert (await admin_client.post(f"/admin/rfqs/{rfq['id']}/confirm")).status_code == 200
    request_id = uuid.UUID(rfq["id"])
    async with SessionLocal() as db:
        await db.execute(update(Rfq).where(Rfq.id == request_id).values(expires_at=utcnow() + timedelta(hours=4)))
        await db.commit()
    wallet = (await seller.get("/wallet")).json()["balance"]
    result = await seller.get(HOME)
    assert "no-store" in result.headers["cache-control"]
    queues = result.json()["queues"]
    assert queues["matches"]["total"] == queues["due"]["total"] == 1
    assert queues["quotes"]["total"] == queues["missed"]["total"] == 0
    item = (await seller.get(path)).json()["items"][0]
    assert item["id"] == rfq["id"] and item["state"] == "new" and not item["dealCode"]
    assert (await seller.get(path + "&offset=1")).json() == {"total": 1, "items": []}
    assert (await buyer.get(path)).json()["total"] == 0
    assert (await seller.get("/wallet")).json()["balance"] == wallet
    async with SessionLocal() as db:
        assert await db.scalar(select(RfqMatch.viewed_at).where(RfqMatch.rfq_id == request_id)) is None
        await db.execute(update(Rfq).where(Rfq.id == request_id).values(expires_at=utcnow() - timedelta(days=10)))
        await db.commit()
    assert (await seller.get(path)).json()["total"] == 0
    assert (await seller.get(HOME + "?period=7d")).json()["queues"]["missed"]["total"] == 0
    assert (await seller.get(HOME)).json()["queues"]["missed"]["total"] == 1
    async with SessionLocal() as db:
        assert (await db.get(Rfq, request_id)).status == "matched"


async def test_sending_a_quote_removes_it_from_outstanding_work(parties, admin_client):
    s = parties["seller_client"]
    rfq = await _opened(s, parties["buyer_client"], admin_client, parties["seller"])
    home = (await s.get(HOME)).json()
    assert home["queues"]["quotes"]["total"] == 1
    assert home["queues"]["matches"]["total"] == 0
    url = f"/matched-rfqs/{rfq['id']}/quote"
    for price in (7200000, 7100000):
        assert (await s.put(url, json=_quote_body(rfq["view"], priceMinor=price))).is_success
    home = (await s.get(HOME)).json()
    assert home["onTime"] == home["matched"] == home["quoted"] == 1
    assert home["queues"]["sent"]["total"] == 1
    assert home["queues"]["quotes"]["total"] == home["queues"]["missed"]["total"] == 0
    assert home["negotiated"] == home["contracted"] == 0


async def test_only_owner_sees_shipping_and_seller_leg(parties, admin_client, make_client):
    code, _ = await _shipped(parties, admin_client, make_client)
    s, b = parties["seller_client"], parties["buyer_client"]
    summary = (await s.get(HOME)).json()
    assert summary["contracted"] == summary["negotiated"] == 1
    async with SessionLocal() as db:
        doc = await db.scalar(select(DealDocument).where(DealDocument.side == "seller", DealDocument.kind == "contract"))
        assert summary["sales"][0]["currency"] == doc.currency
        assert sum(summary["sales"][0]["amountsMinor"]) == doc.value_minor
    assert summary["payment"]["dealCode"] == code
    ship = summary["queues"]["shipments"]["items"][0]
    assert ship["dealCode"] == code and ship["vessel"] == "Maersk Kensington"
    assert "bookingRef" not in ship
    buyer = (await b.get(HOME)).json()
    assert buyer["payment"] is None and not buyer["sales"]
    assert buyer["queues"]["shipments"]["total"] == buyer["queues"]["trades"]["total"] == 0
    assert (await b.get(HOME + "/items?group=shipments")).json()["total"] == 0



async def test_sample_negotiation_and_expired_listing_are_scoped_to_seller(parties, admin_client):
    code, _ = await _requested(parties, admin_client)
    async with SessionLocal() as db:
        listing = await db.get(Product, uuid.UUID(parties["listing"]))
        listing.price_valid_until = utcnow().date() - timedelta(days=1)
        await db.commit()
    seller, buyer = parties["seller_client"], parties["buyer_client"]
    summary = (await seller.get(HOME + "?period=12m")).json()
    assert len(summary["dates"]) == 12
    for key in ("samples", "negotiations", "trades", "health"):
        assert summary["queues"][key]["total"] == 1
        item = (await seller.get(HOME + "/items?group=" + key)).json()["items"][0]
        if key == "health":
            assert item["id"] == parties["listing"] and item["state"] == "price_expired"
        else:
            assert item["dealCode"] == code
        assert (await buyer.get(HOME + "/items?group=" + key)).json()["total"] == 0
