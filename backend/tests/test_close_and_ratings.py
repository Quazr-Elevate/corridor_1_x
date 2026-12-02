"""The close job, ratings and the retained sample (M6 · S13, CX-126, A-088).

Settled deals close on the hourly job unless a claim, a refund or the books
are still open, in which case finance gets one alert; after the close each
side rates the other company for 30 days, then the rating locks, and an
average appears only from three locked ratings; the hub's retained sample
half is returned or destroyed once the deal has ended."""
from __future__ import annotations

import uuid
from datetime import timedelta

from conftest import signup_and_login
from sqlalchemy import func, select, update
from test_acceptance import _arrived, _paid_out
from test_admin_accounts import _new_admin
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models import Deal, DealEvent, DealRating, FinanceAlert, Sample, User
from app.modules.execution import acceptance
from app.modules.ledger import service as ledger
from app.modules.ledger.service import Line


async def _settled(p, admin_client, make_client):
    code, logistics, fin, mgr, mgr2 = await _arrived(p, admin_client, make_client)
    await logistics.post(f"/admin/deals/{code}/delivered")
    assert (await p["buyer_client"].post(f"/deals/{code}/accept")).status_code == 200
    await _paid_out(fin, mgr, mgr2, code, "lc_payment")
    await _paid_out(fin, mgr, mgr2, code, "retention")
    assert (await fin.post(f"/admin/deals/{code}/settle")).json()["settled"] is True
    return code, fin


async def _deal(code: str) -> Deal:
    async with SessionLocal() as db:
        return await db.scalar(select(Deal).where(Deal.code == code))


async def _run_close_job() -> tuple[int, int]:
    async with SessionLocal() as db:
        result = await acceptance.close_due(db)
        await db.commit()
        return result


async def test_the_close_job_waits_for_the_books_and_tells_finance_once(parties, admin_client, make_client):
    p = parties
    code, fin = await _settled(p, admin_client, make_client)
    deal = await _deal(code)
    # A stray posting leaves the buyer receivable open.
    async with SessionLocal() as db:
        stray = await ledger.post(db, kind="adjustment", memo="Stray", deal_id=deal.id, idempotency_key="test:stray",
                                  lines=[Line("buyer_receivable", 100, "INR", "buyer"), Line("bank", -100, "INR")])
        stray_id = stray.id
        await db.commit()

    assert await _run_close_job() == (0, 1)
    assert await _run_close_job() == (0, 1)
    async with SessionLocal() as db:
        alerts = list(await db.scalars(select(FinanceAlert).where(FinanceAlert.deal_id == deal.id,
                                                                    FinanceAlert.kind == "close_blocked")))
    assert len(alerts) == 1 and "buyer receivable" in alerts[0].message  # once, not every hour
    r = await fin.post(f"/admin/deals/{code}/close")
    assert r.status_code == 409 and "buyer receivable" in r.json()["detail"]
    assert (await _deal(code)).status == "SETTLED"

    async with SessionLocal() as db:
        await ledger.reverse(db, stray_id, reason="Posted in error during testing.", admin_id=None)
        await db.commit()
    assert await _run_close_job() == (1, 0)
    async with SessionLocal() as db:
        event = await db.scalar(select(DealEvent).where(DealEvent.deal_id == deal.id, DealEvent.to_status == "CLOSED"))
    assert event.actor_type == "system" and (await _deal(code)).status == "CLOSED"
    assert await _run_close_job() == (0, 0)


async def test_each_side_rates_the_other_for_thirty_days_and_averages_need_three(parties, admin_client, make_client):
    p = parties
    buyer, seller = p["buyer_client"], p["seller_client"]
    code, _ = await _settled(p, admin_client, make_client)
    r = await buyer.get(f"/deals/{code}/rating")
    assert r.status_code == 200 and r.json()["canRate"] is False  # not closed yet
    assert (await buyer.put(f"/deals/{code}/rating", json={"score": 5})).status_code == 409
    await _run_close_job()

    view = (await buyer.get(f"/deals/{code}/rating")).json()
    assert view["canRate"] and view["score"] is None
    assert (await buyer.put(f"/deals/{code}/rating", json={"score": 6})).status_code == 422
    r = await buyer.put(f"/deals/{code}/rating", json={"score": 4, "comment": "Call me on +91 98765 43210."})
    assert r.status_code == 400
    r = await buyer.put(f"/deals/{code}/rating", json={"score": 4, "comment": "Quality as agreed, a week late."})
    assert r.status_code == 200 and r.json()["score"] == 4
    r = await buyer.put(f"/deals/{code}/rating", json={"score": 5})
    assert r.json()["score"] == 5 and r.json()["comment"] is None
    assert (await seller.put(f"/deals/{code}/rating", json={"score": 3})).json()["score"] == 3
    # Each side sees only what it wrote.
    assert (await seller.get(f"/deals/{code}/rating")).json()["score"] == 3
    stranger = make_client()
    await signup_and_login(stranger, "nosy@othermill.in")
    assert (await stranger.get(f"/deals/{code}/rating")).status_code == 404
    assert (await stranger.put(f"/deals/{code}/rating", json={"score": 1})).status_code == 404

    seller_code = (await seller.get("/me")).json()["companyCode"]
    rating = (await buyer.get(f"/companies/{seller_code}/rating")).json()
    assert rating == {"companyCode": seller_code, "rated": False, "average": None, "count": None}  # not locked yet
    assert (await buyer.get("/companies/IN-99999999/rating")).status_code == 404

    # Thirty days on, the ratings lock and count.
    async with SessionLocal() as db:
        await db.execute(update(DealRating).values(locks_at=utcnow() - timedelta(minutes=1)))
        await db.commit()
    r = await buyer.put(f"/deals/{code}/rating", json={"score": 1})
    assert r.status_code == 409 and "locked" in r.json()["detail"]
    assert (await buyer.get(f"/companies/{seller_code}/rating")).json()["rated"] is False  # one of three

    # Two more locked ratings of the seller from other companies.
    deal = await _deal(code)
    async with SessionLocal() as db:
        for i, email in enumerate(("one@othermill.in", "two@othermill.in")):
            other = make_client()
            me = await signup_and_login(other, email)
            business_id = await db.scalar(select(User.business_id).where(User.id == uuid.UUID(me["userId"])))
            db.add(DealRating(id=uuid.uuid4(), deal_id=deal.id, rater_business_id=business_id, rater_side="buyer",
                              rated_business_id=deal.seller_business_id, score=3 + i, locks_at=utcnow() - timedelta(days=1)))
        await db.commit()
    assert (await buyer.get(f"/companies/{seller_code}/rating")).json() == {
        "companyCode": seller_code, "rated": True, "average": 4.0, "count": 3}  # (5 + 3 + 4) / 3


async def test_the_retained_sample_is_returned_or_destroyed_once_the_deal_ends(parties, admin_client, make_client):
    p = parties
    code, _ = await _settled(p, admin_client, make_client)
    deal = await _deal(code)
    async with SessionLocal() as db:
        sample = Sample(id=uuid.uuid4(), deal_id=deal.id, status="split_sealed", retained_seal_no="HUB-0042",
                        forward_seal_no="FWD-0042", created_at=utcnow())
        db.add(sample)
        await db.commit()
    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin2@cor1x.test")
    url = f"/admin/samples/{sample.id}/retained"
    body = {"disposition": "destroy", "note": "Incinerated at the hub, witnessed by two staff."}
    r = await desk.post(url, json=body)
    assert r.status_code == 409 and "until the deal is closed" in r.json()["detail"]
    held = lambda r: {s["id"] for s in r.json()["items"]}  # noqa: E731
    assert str(sample.id) not in held(await desk.get("/admin/samples/retained"))

    await _run_close_job()
    assert str(sample.id) in held(await desk.get("/admin/samples/retained"))
    assert (await fin.post(url, json=body)).status_code == 403
    assert (await desk.post(url, json={**body, "disposition": "lose"})).status_code == 422
    r = await desk.post(url, json=body)
    assert r.status_code == 200 and r.json()["retainedDisposition"] == "destroy" and r.json()["retainedDisposedAt"]
    assert (await desk.post(url, json={**body, "disposition": "return"})).status_code == 409
    assert str(sample.id) not in held(await desk.get("/admin/samples/retained"))
    async with SessionLocal() as db:
        assert await db.scalar(select(func.count()).select_from(Sample).where(Sample.retained_disposition == "destroy")) == 1
