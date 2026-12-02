"""Pair watch, approach reports and the compliance calendar (M6 · S14,
CX-127, CX-128, A-088).

A pair quiet past the reorder cycle lands in the desk's queue once; a
reported approach, confirmed by a desk manager, credits the reporter and
flags the other company, whose term sheets then need escrow or LC on its
side; the calendar generates obligations from their sources, shows what is
due within 7 days, and a recurring one rolls on when done."""
from __future__ import annotations

from datetime import date, timedelta

import pytest
from conftest import signup_and_login
from sqlalchemy import select, update
from test_admin_accounts import _new_admin
from test_close_and_ratings import _deal, _run_close_job, _settled
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.errors import BadRequest
from app.core.time import utcnow
from app.models import Business, Deal, BusinessDocument, CreditLedgerEntry, DealEvent, MerchantingClock, Obligation
from app.models.business_document import DocStatus
from app.modules.circumvention import service as circumvention
from app.modules.obligations import service as obligations

NOTE = {"note": "Spoke to both companies by phone."}
REPORT = {"description": "Their sales manager emailed us offering the next lot at a lower price, outside the platform."}


async def _closed(p, admin_client, make_client) -> str:
    code, _ = await _settled(p, admin_client, make_client)
    await _run_close_job()
    return code


async def _sweep_pairs() -> int:
    async with SessionLocal() as db:
        n = await circumvention.sweep(db)
        await db.commit()
        return n


async def _sweep_calendar():
    async with SessionLocal() as db:
        swept = await obligations.sweep(db)
        await db.commit()
        return swept


async def test_a_pair_gone_quiet_is_queued_for_the_desk_once(parties, admin_client, make_client):
    p = parties
    code = await _closed(p, admin_client, make_client)
    assert await _sweep_pairs() == 0  # closed today: not quiet yet
    deal = await _deal(code)
    async with SessionLocal() as db:
        await db.execute(update(DealEvent).where(DealEvent.deal_id == deal.id, DealEvent.to_status == "CLOSED")
                         .values(created_at=utcnow() - timedelta(days=100)))
        await db.execute(update(Deal).where(Deal.id == deal.id).values(created_at=utcnow() - timedelta(days=200)))
        await db.commit()
    assert await _sweep_pairs() == 1
    assert await _sweep_pairs() == 0  # not twice

    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    _, reviewer = await _new_admin(admin_client, make_client, role="reviewer", email="rev3@cor1x.test")
    assert (await reviewer.get("/admin/pair-watch")).status_code == 403
    [w] = (await desk.get("/admin/pair-watch")).json()["items"]
    assert w["dealsClosed"] == 1 and w["quietDays"] >= 100
    assert w["sellerCode"] == (await p["seller_client"].get("/me")).json()["companyCode"]
    r = await desk.post(f"/admin/pair-watch/{w['id']}/resolve", json={"outcome": "contacted", **NOTE})
    assert r.status_code == 200
    assert (await desk.post(f"/admin/pair-watch/{w['id']}/resolve", json={"outcome": "dismissed", **NOTE})).status_code == 409
    assert (await desk.get("/admin/pair-watch")).json()["items"] == []
    assert await _sweep_pairs() == 0  # this quiet spell has been worked


async def test_a_confirmed_report_credits_the_reporter_and_secures_the_other_side(parties, admin_client, make_client):
    p = parties
    buyer, seller = p["buyer_client"], p["seller_client"]
    code = await _closed(p, admin_client, make_client)
    assert (await buyer.post(f"/deals/{code}/approach-reports", json={"description": "Too short"})).status_code == 422
    r = await buyer.post(f"/deals/{code}/approach-reports", json=REPORT)
    assert r.status_code == 201 and r.json()["status"] == "open", r.text
    rid = r.json()["id"]
    assert (await buyer.post(f"/deals/{code}/approach-reports", json=REPORT)).status_code == 409
    stranger = make_client()
    await signup_and_login(stranger, "nosy@othermill.in")
    assert (await stranger.post(f"/deals/{code}/approach-reports", json=REPORT)).status_code == 404
    assert (await seller.get("/me/approach-reports")).json()["items"] == []  # the reported side sees nothing

    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    _, manager = await _new_admin(admin_client, make_client, role="desk_manager", email="deskmgr@cor1x.test")
    [row] = (await desk.get("/admin/approach-reports")).json()["items"]
    assert row["reportedCode"] == (await seller.get("/me")).json()["companyCode"] and not row["reportedFlagged"]
    decision = {"note": "The buyer forwarded the email; the sender matches the seller's domain."}
    assert (await desk.post(f"/admin/approach-reports/{rid}/confirm", json=decision)).status_code == 403
    r = await manager.post(f"/admin/approach-reports/{rid}/confirm", json=decision)
    assert r.status_code == 200 and r.json()["reportedFlagged"] and r.json()["credited"] == 5
    assert (await manager.post(f"/admin/approach-reports/{rid}/confirm", json=decision)).status_code == 409
    mine = (await buyer.get("/me/approach-reports")).json()["items"]
    assert mine[0]["status"] == "confirmed" and mine[0]["credited"] == 5
    deal = await _deal(code)
    async with SessionLocal() as db:
        line = await db.scalar(select(CreditLedgerEntry).where(CreditLedgerEntry.idempotency_key == f"approach_report:{rid}"))
        assert line.entry_type == "ADJUSTMENT" and line.amount == 5 and line.business_id == deal.buyer_business_id
        # The flagged seller's side must now be secured; the buyer's needn't be.
        with pytest.raises(BadRequest, match="escrow or a letter of credit"):
            await circumvention.check_terms(db, deal, "advance", "advance")
        await circumvention.check_terms(db, deal, "advance", "lc_sight")

    seller_code = row["reportedCode"]
    lift = {"reason": "Reviewed after six clean months on secured terms."}
    assert (await desk.post(f"/admin/companies/{seller_code}/circumvention/lift", json=lift)).status_code == 403
    assert (await manager.post(f"/admin/companies/{seller_code}/circumvention/lift", json=lift)).json()["flaggedAt"] is None
    assert (await manager.post(f"/admin/companies/{seller_code}/circumvention/lift", json=lift)).status_code == 409
    async with SessionLocal() as db:
        await circumvention.check_terms(db, deal, "advance", "advance")


async def test_the_calendar_generates_shows_due_and_rolls_recurring_obligations(parties, admin_client, make_client):
    p = parties
    code = await _closed(p, admin_client, make_client)
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin3@cor1x.test")
    _, fmgr = await _new_admin(admin_client, make_client, role="finance_manager", email="fmgr3@cor1x.test")
    _, reviewer = await _new_admin(admin_client, make_client, role="reviewer", email="rev4@cor1x.test")

    # Hand-entered: only a calendar manager adds one, and never a generated kind.
    soon = (utcnow().date() + timedelta(days=3)).isoformat()
    body = {"kind": "licence_renewal", "subject": "APEDA RCMC renewal", "dueOn": soon, "ownerRole": "finance",
            "recurrence": "yearly"}
    assert (await fin.post("/admin/obligations", json=body)).status_code == 403
    assert (await fmgr.post("/admin/obligations", json={**body, "kind": "sanctions_rescreen"})).status_code == 422
    r = await fmgr.post("/admin/obligations", json=body)
    assert r.status_code == 201 and r.json()["generated"] is False
    oid = r.json()["id"]

    # A KYB document's expiry, set by a reviewer.
    deal = await _deal(code)
    async with SessionLocal() as db:
        doc = BusinessDocument(business_id=deal.seller_business_id, doc_type="Import Export Code",
                               value_encrypted="sealed", value_key_version=1, value_hash="0" * 64, value_last4="0042",
                               status=DocStatus.approved)
        db.add(doc)
        await db.commit()
    past = (utcnow().date() - timedelta(days=1)).isoformat()
    assert (await reviewer.post(f"/admin/docs/{doc.id}/expiry", json={"expiresOn": past})).status_code == 400
    expiry = (utcnow().date() + timedelta(days=5)).isoformat()
    assert (await fin.post(f"/admin/docs/{doc.id}/expiry", json={"expiresOn": expiry})).status_code == 403
    assert (await reviewer.post(f"/admin/docs/{doc.id}/expiry", json={"expiresOn": expiry})).status_code == 204

    swept = await _sweep_calendar()
    assert swept.newly_due >= 2
    again = await _sweep_calendar()
    assert again.added == 0 and again.newly_due == 0  # nothing twice
    due = {o["kind"]: o for o in (await fin.get("/admin/obligations")).json()["items"]}
    assert due["licence_renewal"]["dueOn"] == soon and due["document_expiry"]["ownerRole"] == "reviewer"
    async with SessionLocal() as db:
        rescreens = list(await db.scalars(select(Obligation).where(Obligation.kind == "sanctions_rescreen")))
        verified = list(await db.scalars(select(Business).where(Business.verified_at.is_not(None))))
        open_clocks = list(await db.scalars(select(MerchantingClock).where(MerchantingClock.completed_at.is_(None))))
        clock_obs = {o.source_id for o in await db.scalars(select(Obligation).where(Obligation.kind == "merchanting_clock",
                                                                                   Obligation.status == "open"))}
    assert len(rescreens) == len(verified) and all(o.recurrence == "yearly" for o in rescreens)
    assert {str(c.id) for c in open_clocks} <= clock_obs

    # Generated ones close with their source; hand-entered ones roll on when done.
    gen = due["document_expiry"]["id"]
    assert (await fmgr.post(f"/admin/obligations/{gen}/cancel", json=NOTE)).status_code == 409
    assert (await reviewer.post(f"/admin/docs/{doc.id}/expiry", json={"expiresOn": None})).status_code == 204
    assert "document_expiry" not in {o["kind"] for o in (await fin.get("/admin/obligations")).json()["items"]}
    r = await fmgr.post(f"/admin/obligations/{oid}/done", json={"note": "Renewed; certificate RC-2027-118 filed."})
    assert r.json()["status"] == "done"
    nxt = [o for o in (await fin.get("/admin/obligations?scope=open")).json()["items"] if o["kind"] == "licence_renewal"]
    assert [o["dueOn"] for o in nxt] == [(date.fromisoformat(soon).replace(year=date.fromisoformat(soon).year + 1)).isoformat()]
    assert (await fmgr.post(f"/admin/obligations/{oid}/done", json=NOTE)).status_code == 409


def test_a_month_end_stays_inside_the_month():
    assert obligations.next_due(date(2027, 1, 31), "monthly") == date(2027, 2, 28)
    assert obligations.next_due(date(2027, 11, 30), "quarterly") == date(2028, 2, 29)
    assert obligations.next_due(date(2028, 2, 29), "yearly") == date(2029, 2, 28)
