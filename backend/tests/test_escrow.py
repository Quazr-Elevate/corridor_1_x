"""Escrow releases and merchanting clocks (M5 · S10, CX-113, CX-114, A-084).

The buyer's escrow deposit moves against the sale in two stages, each
asked for by finance and approved by a finance manager and logistics, two
different people, neither the one who asked. The merchanting clocks warn
finance a month before a deadline, count a missed one as a default, and
raise an alert at the second default in a year."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from test_admin_accounts import _new_admin
from test_banking import MAP, _csv, _verified_buyer_account
from test_contracts import PURCHASE, REVIEWED, TERMS
from test_payment_terms import _sign_contracts, _signed_lois
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import ensure_aware, utcnow
from app.models import Deal, FinanceAlert, LedgerTransaction, MerchantingClock
from app.modules.escrow import clocks

DEPOSIT = 41_580_000_00  # ₹83,160 × 500 MT, all of it into escrow
STAGE_2 = DEPOSIT // 10  # the retention share (10 %, placeholder)
APPROVE = {"decision": "approve", "note": "Bill of lading MSKU-4471 checked against the contract."}


async def _escrow_deal(p, admin_client, make_client) -> str:
    _, desk = await _new_admin(admin_client, make_client, role="desk_manager", email="mgr@cor1x.test")
    code = await _signed_lois(p, admin_client, desk, buyerPaymentTerms="escrow")
    r = await admin_client.post(f"/admin/deals/{code}/contracts",
                                json={"sales": TERMS, "purchase": PURCHASE, "legalReviewNote": REVIEWED})
    assert r.status_code == 201, r.text
    await _sign_contracts(p, desk, code)
    return code


async def _team(admin_client, make_client):
    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")
    _, mgr = await _new_admin(admin_client, make_client, role="finance_manager", email="finmgr@cor1x.test")
    _, logi = await _new_admin(admin_client, make_client, role="logistics", email="logi@cor1x.test")
    return fin, mgr, logi


async def _deposit_received(p, code, fin, mgr) -> None:
    await _verified_buyer_account(p, mgr)
    stmap = (await fin.post("/admin/statement-maps", json=MAP)).json()
    statement = _csv(("02/12/2026", "41580000.00", f"NEFT {code} escrow", "50100123456789"))
    r = await fin.post("/admin/statements", data={"mapId": stmap["id"]}, files={"file": ("e.csv", statement, "text/csv")})
    assert r.json()["linesMatched"] == 1, r.text


async def _set_status(code: str, status: str) -> None:
    async with SessionLocal() as db:
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        deal.status = status
        await db.commit()


def _buyer(books) -> dict:
    return {l["leg"]: l["balances"] for l in books["legs"]}["buyer"]


async def test_the_deposit_is_released_in_two_approved_stages(parties, admin_client, make_client):
    p = parties
    code = await _escrow_deal(p, admin_client, make_client)
    fin, mgr, logi = await _team(admin_client, make_client)
    url = f"/admin/deals/{code}/escrow-releases"

    # Nothing can be asked for before the deposit is in.
    await _set_status(code, "SHIPPED")
    r = await fin.post(url, json={"stage": 1})
    assert r.status_code == 409 and "deposit" in r.json()["detail"]
    await _set_status(code, "CONTRACTED")
    await _deposit_received(p, code, fin, mgr)
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    assert _buyer(books)["buyer_escrow"]["INR"] == -DEPOSIT and _buyer(books)["buyer_receivable"]["INR"] == DEPOSIT

    # Stage 1 waits for shipment.
    r = await fin.post(url, json={"stage": 1})
    assert r.status_code == 409 and "shipped" in r.json()["detail"]
    await _set_status(code, "SHIPPED")
    assert (await fin.post(url, json={"stage": 2})).status_code == 409  # stage 1 first
    r = await fin.post(url, json={"stage": 1})
    assert r.status_code == 201, r.text
    release = r.json()
    assert (release["amountMinor"], release["status"]) == (DEPOSIT - STAGE_2, "requested")
    assert (await fin.post(url, json={"stage": 1})).status_code == 409  # one request at a time

    # Each side approves on its own route; finance can't approve its own request.
    rid = release["id"]
    assert (await fin.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)).status_code == 403
    assert (await logi.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)).status_code == 403
    waiting = (await logi.get("/admin/escrow-releases")).json()["items"]
    assert [w["id"] for w in waiting] == [rid]
    r = await logi.post(f"/admin/escrow-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.json()["status"] == "requested"  # one approval moves nothing
    assert _buyer((await fin.get(f"/admin/deals/{code}/ledger")).json())["buyer_escrow"]["INR"] == -DEPOSIT
    r = await mgr.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)
    assert r.status_code == 200 and r.json()["status"] == "released" and len(r.json()["approvals"]) == 2
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    assert _buyer(books)["buyer_escrow"]["INR"] == -STAGE_2 and _buyer(books)["buyer_receivable"]["INR"] == STAGE_2
    assert books["balanced"]

    # Stage 2 waits for acceptance, then clears both accounts.
    r = await fin.post(url, json={"stage": 2})
    assert r.status_code == 409 and "accepted" in r.json()["detail"]
    await _set_status(code, "ACCEPTED")
    rid = (await fin.post(url, json={"stage": 2})).json()["id"]
    await mgr.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)
    r = await logi.post(f"/admin/escrow-releases/{rid}/logistics-decision", json=APPROVE)
    assert (r.json()["amountMinor"], r.json()["status"]) == (STAGE_2, "released")
    books = (await fin.get(f"/admin/deals/{code}/ledger")).json()
    assert _buyer(books)["buyer_escrow"]["INR"] == 0 and _buyer(books)["buyer_receivable"]["INR"] == 0
    escrow = (await logi.get(f"/admin/deals/{code}/escrow")).json()
    assert escrow["stageAmounts"] == [DEPOSIT - STAGE_2, STAGE_2] and [x["status"] for x in escrow["releases"]] == ["released"] * 2


async def test_two_different_people_approve_and_the_asker_isnt_one(parties, admin_client, make_client):
    p = parties
    code = await _escrow_deal(p, admin_client, make_client)
    fin, mgr, logi = await _team(admin_client, make_client)
    await _deposit_received(p, code, fin, mgr)
    await _set_status(code, "SHIPPED")
    url = f"/admin/deals/{code}/escrow-releases"

    # A finance manager may ask, but then can't approve it.
    rid = (await mgr.post(url, json={"stage": 1})).json()["id"]
    r = await mgr.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)
    assert r.status_code == 403 and "someone else" in r.json()["detail"]
    # A refusal ends the request; finance may ask again.
    r = await logi.post(f"/admin/escrow-releases/{rid}/logistics-decision",
                        json={"decision": "reject", "note": "The B/L names the wrong port of discharge."})
    assert (r.json()["status"], r.json()["rejectedReason"]) == ("rejected", "The B/L names the wrong port of discharge.")
    assert (await mgr.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)).status_code == 409

    # Someone holding both permissions still counts once.
    rid = (await fin.post(url, json={"stage": 1})).json()["id"]
    assert (await admin_client.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)).status_code == 200
    r = await admin_client.post(f"/admin/escrow-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.status_code == 403 and "Two different people" in r.json()["detail"]
    assert (await mgr.post(f"/admin/escrow-releases/{rid}/finance-decision", json=APPROVE)).status_code == 409

    # A dispute opened between approvals holds the money.
    await _set_status(code, "DISPUTED")
    r = await logi.post(f"/admin/escrow-releases/{rid}/logistics-decision", json=APPROVE)
    assert r.status_code == 409
    async with SessionLocal() as db:
        kinds = set(await db.scalars(select(LedgerTransaction.kind).join(Deal, Deal.id == LedgerTransaction.deal_id)
                                     .where(Deal.code == code)))
    assert "escrow_release" not in kinds


async def test_a_deal_off_escrow_has_nothing_to_release(parties, admin_client, make_client):
    p = parties
    _, desk = await _new_admin(admin_client, make_client, role="desk_manager", email="mgr@cor1x.test")
    code = await _signed_lois(p, admin_client, desk)  # LC at sight
    await admin_client.post(f"/admin/deals/{code}/contracts", json={"sales": TERMS, "purchase": PURCHASE, "legalReviewNote": REVIEWED})
    await _sign_contracts(p, desk, code)
    await _set_status(code, "SHIPPED")
    r = await admin_client.post(f"/admin/deals/{code}/escrow-releases", json={"stage": 1})
    assert r.status_code == 409 and "escrow terms" in r.json()["detail"]
    assert (await admin_client.get(f"/admin/deals/{code}/escrow")).status_code == 404


async def test_clocks_warn_a_month_ahead_and_count_defaults(parties, admin_client, make_client):
    p = parties
    code = await _escrow_deal(p, admin_client, make_client)
    fin, _, logi = await _team(admin_client, make_client)
    async with SessionLocal() as db:
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        (completion,) = list(await db.scalars(select(MerchantingClock).where(MerchantingClock.deal_id == deal.id)))
        started, deadline = ensure_aware(completion.started_at), ensure_aware(completion.deadline_at)
        assert completion.kind == "completion" and 270 <= (deadline - started).days <= 276  # nine months

        assert await clocks.sweep(db, utcnow()) == clocks.SweepResult(0, 0, 0)
        assert (await clocks.sweep(db, deadline - timedelta(days=29))).warned == 1
        assert (await clocks.sweep(db, deadline - timedelta(days=28))).warned == 0  # once
        assert (await clocks.sweep(db, deadline + timedelta(hours=1))).defaulted == 1

        # A second default inside twelve months: the outlay, started long ago.
        await clocks.start_outlay(db, deal, deadline - timedelta(days=200))
        assert (await clocks.sweep(db, deadline + timedelta(hours=2))).defaulted == 1
        await db.commit()
        kinds = sorted(await db.scalars(select(FinanceAlert.kind)))
    assert kinds == ["deadline_missed", "deadline_missed", "deadline_near", "second_default"]

    overview = (await fin.get("/admin/merchanting-clocks")).json()
    assert {c["kind"] for c in overview["clocks"]} == {"completion", "outlay"}
    alerts = (await fin.get("/admin/finance-alerts")).json()["items"]
    assert len(alerts) == 4 and all(a["dealCode"] == code for a in alerts)
    second = next(a for a in alerts if a["kind"] == "second_default")
    assert "caution-listing" in second["message"]
    assert (await logi.post(f"/admin/finance-alerts/{second['id']}/acknowledge")).status_code == 403
    assert (await fin.post(f"/admin/finance-alerts/{second['id']}/acknowledge")).status_code == 200
    assert (await fin.post(f"/admin/finance-alerts/{second['id']}/acknowledge")).status_code == 409
    assert len((await fin.get("/admin/finance-alerts")).json()["items"]) == 3


async def test_clocks_stop_when_the_deal_completes_and_the_buyer_has_paid(parties, admin_client, make_client):
    p = parties
    code = await _escrow_deal(p, admin_client, make_client)
    fin, mgr, _ = await _team(admin_client, make_client)
    async with SessionLocal() as db:
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        await clocks.start_outlay(db, deal, utcnow())
        again = await clocks.start_outlay(db, deal, utcnow() + timedelta(days=10))  # a later payout leaves it
        assert ensure_aware(again.started_at) < utcnow()
        await db.commit()
    await _deposit_received(p, code, fin, mgr)  # the buyer's only milestone clears
    async with SessionLocal() as db:
        assert (await clocks.sweep(db)).completed == 1  # the outlay is recovered
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        deal.status = "SETTLED"
        assert (await clocks.sweep(db)).completed == 1
        await db.commit()
        open_clocks = await db.scalar(select(MerchantingClock.id).where(MerchantingClock.completed_at.is_(None)))
    assert open_clocks is None
    assert (await fin.get("/admin/merchanting-clocks")).json()["clocks"] == []
