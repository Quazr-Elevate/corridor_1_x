"""The claims ladder (M6 · S13, CX-124, A-088).

A claim reserves its amount and disputes the deal; the desk climbs the
ladder; nothing settles above what the child claims will recover unless a
finance manager approves the shortfall; settling takes the seller's share
off its unpaid payments, retention first, and leaves a refund that only two
people other than the maker can approve. Only the buyer sees its own claim,
and never the other leg's part of it."""
from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import func, select, update
from test_acceptance import _arrived, _paid_out
from test_admin_accounts import _new_admin
from test_payouts import OK, _payables
from test_quotes import parties  # noqa: F401  (fixture)

from conftest import PDF_BYTES, png_bytes

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models import BankAccount, Deal, LedgerEntry

CLAIM = {"reason": "Broken grain at 9 % against a 5 % limit in three of the eight containers.",
         "amountMinor": 600_000_00}
RETENTION = 3_600_000_00  # 10 % of the ₹3,60,00,000 purchase value
NOTE = {"note": "Checked against the inspection certificate."}


async def _claimed(p, admin_client, make_client):
    code, logistics, fin, mgr, mgr2 = await _arrived(p, admin_client, make_client)
    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    r = await p["buyer_client"].post(f"/deals/{code}/claims", json=CLAIM)
    assert r.status_code == 201, r.text
    return code, r.json()["id"], desk, logistics, fin, mgr, mgr2


async def _balance(code: str, account: str, currency: str = "INR") -> int:
    async with SessionLocal() as db:
        deal_id = await db.scalar(select(Deal.id).where(Deal.code == code))
        return int(await db.scalar(select(func.coalesce(func.sum(LedgerEntry.amount_minor), 0)).where(
            LedgerEntry.deal_id == deal_id, LedgerEntry.account == account, LedgerEntry.currency == currency)))


async def _cool_all_accounts() -> None:
    async with SessionLocal() as db:
        await db.execute(update(BankAccount).values(cooling_off_until=utcnow() - timedelta(hours=1)))
        await db.commit()


async def test_a_claim_settles_against_the_seller_and_is_refunded_by_two_approvers(parties, admin_client, make_client):
    p = parties
    code, claim_id, desk, logistics, fin, mgr, mgr2 = await _claimed(p, admin_client, make_client)
    buyer = p["buyer_client"]
    assert await _balance(code, "claim_reserve") == -600_000_00  # reserved in the same transaction

    # Evidence: the buyer's photo; a file that isn't an image or PDF is refused.
    r = await buyer.post(f"/deals/{code}/claim/evidence", data={"kind": "photo"},
                         files={"file": ("hold.png", png_bytes(), "image/png")})
    assert r.status_code == 201 and r.json()["evidence"][0]["byBuyer"], r.text
    r = await buyer.post(f"/deals/{code}/claim/evidence", data={"kind": "photo"},
                         files={"file": ("x.txt", b"just text", "text/plain")})
    assert r.status_code == 415

    url = f"/admin/claims/{claim_id}"
    assert (await logistics.post(f"{url}/review", json=NOTE)).status_code == 403  # not the desk
    r = await desk.post(f"{url}/review", json=NOTE)
    assert r.status_code == 200 and r.json()["status"] == "review" and "offer" in r.json()["nextSteps"]
    assert (await desk.post(f"{url}/review", json=NOTE)).status_code == 409  # already there
    r = await desk.post(f"{url}/survey", json=NOTE)
    assert r.json()["status"] == "survey"
    r = await desk.post(f"{url}/evidence", data={"kind": "survey"},
                        files={"file": ("survey.pdf", PDF_BYTES, "application/pdf")})
    assert r.status_code == 201 and len(r.json()["evidence"]) == 2
    # The buyer sees its own file only.
    assert [e["kind"] for e in (await buyer.get(f"/deals/{code}/claim")).json()["evidence"]] == ["photo"]

    # Nothing to recover yet, so no offer.
    offer = {"amountMinor": 500_000_00, "note": "2 % allowance on the three containers."}
    r = await desk.post(f"{url}/offer", json=offer)
    assert r.status_code == 409 and "finance manager" in r.json()["detail"]
    r = await desk.post(f"{url}/children", json={"against": "seller", "recoverableMinor": 500_000_00,
                                                 "currency": "AED", "note": "Seller's quality warranty."})
    assert r.status_code == 400  # the purchase contract is in INR
    r = await desk.post(f"{url}/children", json={"against": "seller", "recoverableMinor": 500_000_00,
                                                 "currency": "INR", "note": "Seller's quality warranty, clause 8."})
    assert r.status_code == 201 and r.json()["recoverableMinor"] == 500_000_00
    assert (await desk.post(f"{url}/offer", json={**offer, "amountMinor": 700_000_00})).status_code == 400  # > claimed
    r = await desk.post(f"{url}/offer", json=offer)
    assert r.status_code == 200 and r.json()["status"] == "offer", r.text

    # The buyer turns it down, the desk offers again, the buyer accepts.
    assert (await desk.post(f"/deals/{code}/claim/accept-offer")).status_code in (401, 403, 404)
    r = await buyer.post(f"/deals/{code}/claim/reject-offer", json={"note": "Too low for the sorting cost."})
    assert r.json()["status"] == "review"
    await desk.post(f"{url}/offer", json=offer)
    view = (await buyer.get(f"/deals/{code}/claim")).json()
    assert view["canRespond"] and view["offerMinor"] == 500_000_00
    assert "children" not in view and "shortfallLimitMinor" not in view
    r = await buyer.post(f"/deals/{code}/claim/accept-offer")
    assert r.status_code == 200 and r.json()["status"] == "settled" and r.json()["settledMinor"] == 500_000_00
    assert (await buyer.get(f"/deals/{code}/acceptance")).json()["status"] == "ACCEPTED"
    assert (await buyer.post(f"/deals/{code}/claim/withdraw")).status_code == 409

    # The reserve is released; the seller's retention is reduced by the recovery.
    assert await _balance(code, "claim_reserve") == 0
    payables = await _payables(fin, code)
    assert payables["retention"]["amountMinor"] == RETENTION - 500_000_00
    desk_view = (await desk.get(f"/admin/deals/{code}/claim")).json()
    assert desk_view["children"][0]["status"] == "applied" and desk_view["children"][0]["appliedMinor"] == 500_000_00

    # The refund: the maker never approves; two others do; then it's recorded paid.
    await _cool_all_accounts()
    assert (await desk.post(f"{url}/refund")).status_code == 403
    r = await fin.post(f"{url}/refund")
    assert r.status_code == 201 and r.json()["amountMinor"] == 500_000_00, r.text
    assert (await fin.post(f"{url}/refund")).status_code == 409
    rid = r.json()["id"]
    assert (await fin.post(f"/admin/refunds/{rid}/approve", json=OK)).status_code == 403
    assert (await mgr.post(f"/admin/refunds/{rid}/approve", json=OK)).json()["status"] == "requested"
    assert (await mgr.post(f"/admin/refunds/{rid}/approve", json=OK)).status_code == 409
    assert (await mgr2.post(f"/admin/refunds/{rid}/approve", json=OK)).json()["status"] == "approved"
    assert [x["id"] for x in (await fin.get("/admin/refunds")).json()["items"]] == [rid]
    r = await fin.post(f"/admin/refunds/{rid}/paid", json={"bankReference": "UTR-REFUND-1"})
    assert r.json()["status"] == "paid"
    assert (await buyer.get(f"/deals/{code}/claim")).json()["refund"]["status"] == "paid"

    # The seller is paid what's left, and the deal's books net to zero.
    await _paid_out(fin, mgr, mgr2, code, "lc_payment")
    await _paid_out(fin, mgr, mgr2, code, "retention")
    r = await fin.post(f"/admin/deals/{code}/settle")
    assert r.json()["settled"] is True, r.json()
    for account in ("buyer_receivable", "seller_payable", "claim_reserve"):
        assert await _balance(code, account) == 0


async def test_a_shortfall_needs_a_finance_manager(parties, admin_client, make_client):
    p = parties
    code, claim_id, desk, _, fin, mgr, _ = await _claimed(p, admin_client, make_client)
    url = f"/admin/claims/{claim_id}"
    await desk.post(f"{url}/review", json=NOTE)
    offer = {"amountMinor": 200_000_00, "note": "Goodwill on a borderline result."}
    assert (await desk.post(f"{url}/offer", json=offer)).status_code == 409

    shortfall = {"limitMinor": 200_000_00, "reason": "Long-standing buyer; the seller's result was borderline."}
    assert (await desk.post(f"{url}/shortfall", json=shortfall)).status_code == 403
    assert (await fin.post(f"{url}/shortfall", json=shortfall)).status_code == 403  # finance, not its manager
    assert (await mgr.post(f"{url}/shortfall", json={**shortfall, "limitMinor": 900_000_00})).status_code == 400
    r = await mgr.post(f"{url}/shortfall", json=shortfall)
    assert r.status_code == 200 and r.json()["shortfallLimitMinor"] == 200_000_00
    assert (await desk.post(f"{url}/offer", json={**offer, "amountMinor": 200_000_01})).status_code == 409
    assert (await desk.post(f"{url}/offer", json=offer)).json()["status"] == "offer"

    r = await p["buyer_client"].post(f"/deals/{code}/claim/accept-offer")
    assert r.json()["status"] == "settled"
    # Nothing came off the seller: Corridor One X carries the 2 lakh, and the refund is still owed.
    assert (await _payables(fin, code))["retention"]["amountMinor"] == RETENTION
    r = await fin.post(f"/admin/deals/{code}/settle")
    assert r.json()["settled"] is False and any("buyer receivable" in x for x in r.json()["problems"])


async def test_an_escalated_claim_settles_on_the_award_and_the_insurer_pays_later(parties, admin_client, make_client):
    p = parties
    code, claim_id, desk, _, fin, _, _ = await _claimed(p, admin_client, make_client)
    url = f"/admin/claims/{claim_id}"
    r = await desk.post(f"{url}/children", json={"against": "insurer", "recoverableMinor": 300_000_00,
                                                 "currency": "INR", "note": "Cargo policy, particular average."})
    child = r.json()["children"][0]["id"]
    assert (await fin.post(f"/admin/child-claims/{child}/recovered",
                           json={"bankReference": "INS-1"})).status_code == 409  # not settled yet
    assert (await desk.post(f"{url}/award", json={"amountMinor": 1, "note": "x" * 5})).status_code == 409  # not escalated
    assert (await desk.post(f"{url}/escalate", json=NOTE)).json()["status"] == "escalated"
    assert (await p["buyer_client"].post(f"/deals/{code}/claim/accept-offer")).status_code == 409
    r = await desk.post(f"{url}/award", json={"amountMinor": 300_000_00, "note": "Award of the tribunal, 1 Dec."})
    assert r.json()["status"] == "settled" and r.json()["settledMinor"] == 300_000_00, r.text
    assert (await p["buyer_client"].get(f"/deals/{code}/acceptance")).json()["status"] == "ACCEPTED"

    assert (await desk.post(f"/admin/child-claims/{child}/recovered",
                            json={"bankReference": "INS-1"})).status_code == 403  # finance records money in
    margin, bank = await _balance(code, "corridor_margin"), await _balance(code, "bank")
    r = await fin.post(f"/admin/child-claims/{child}/recovered", json={"bankReference": "INS-CLM-0042"})
    assert r.json()["children"][0]["status"] == "recovered"
    # The insurer's money comes in and covers the award Corridor One X owes.
    assert await _balance(code, "bank") - bank == 300_000_00
    assert await _balance(code, "corridor_margin") - margin == -300_000_00


async def test_only_the_buyer_sees_and_moves_its_claim(parties, admin_client, make_client):
    p = parties
    code, claim_id, desk, *_ = await _claimed(p, admin_client, make_client)
    seller = p["seller_client"]
    for path in ("/claim", "/claim/withdraw", "/claim/accept-offer"):
        r = await (seller.get if path == "/claim" else seller.post)(f"/deals/{code}{path}")
        assert r.status_code == 404, path
    r = await seller.post(f"/deals/{code}/claim/evidence", data={"kind": "photo"},
                          files={"file": ("a.png", png_bytes(), "image/png")})
    assert r.status_code == 404
    desk_file = (await desk.post(f"/admin/claims/{claim_id}/evidence", data={"kind": "survey"},
                                 files={"file": ("s.pdf", PDF_BYTES, "application/pdf")})).json()["evidence"][0]["id"]
    assert (await p["buyer_client"].get(f"/deals/{code}/claim/evidence/{desk_file}")).status_code == 404
    assert (await desk.get(f"/admin/claims/{claim_id}/evidence/{desk_file}")).status_code == 200
    assert (await desk.get(f"/admin/claims/{uuid.uuid4()}/evidence/{desk_file}")).status_code == 404
    assert (await p["buyer_client"].post(f"/deals/{code}/claim/accept-offer")).status_code == 409  # no offer
