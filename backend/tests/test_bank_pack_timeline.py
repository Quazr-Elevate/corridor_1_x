"""The bank document pack and each party's timeline (M5 · S11, CX-118,
CX-119, A-086).

A leg's pack is downloadable only when every document is in and passing;
payouts will refuse an incomplete one. Each party's timeline shows its own
next step, the vessel and ETA, and its own B/L number, never the other's."""
from __future__ import annotations

import io
import zipfile

from conftest import signup_and_login
from sqlalchemy import select
from test_admin_accounts import _new_admin
from test_quotes import parties  # noqa: F401  (fixture)
from test_shipping import BOOKING, GOOD_BL, SALES_VALUE, _inspected, _upload

from app.core.db import SessionLocal
from app.models import AdminAction, Deal
from app.modules.execution import pack

WHY = {"reason": "Presenting documents to the AD bank for the LC."}


async def _shipped(p, admin_client, make_client, *, seller_bl: bool = False):
    code, logistics = await _inspected(p, admin_client, make_client)
    await logistics.put(f"/admin/deals/{code}/shipment", json=BOOKING)
    await logistics.post(f"/admin/deals/{code}/shipping-documents/generate")
    await _upload(logistics, code, "bill_of_lading", "buyer", GOOD_BL)
    await _upload(logistics, code, "insurance", "buyer",
                  {"number": "POL-78", "insurer": "ICICI Lombard", "insuredAmountMinor": SALES_VALUE * 110 // 100, "currency": "INR"})
    if seller_bl:
        await _upload(logistics, code, "bill_of_lading", "seller", {**GOOD_BL, "number": "SELLER-BL-9", "shipper": "Mill"})
    assert (await logistics.post(f"/admin/deals/{code}/shipped")).json()["dealStatus"] == "SHIPPED"
    return code, logistics


async def test_a_pack_is_given_only_when_complete(parties, admin_client, make_client):
    p = parties
    code, logistics = await _shipped(p, admin_client, make_client)
    _, finance = await _new_admin(admin_client, make_client, role="finance", email="fin@cor1x.test")

    legs = {l["leg"]: l for l in (await finance.get(f"/admin/deals/{code}/bank-pack")).json()["legs"]}
    assert legs["buyer"]["complete"] is True
    assert legs["seller"] == {"leg": "seller", "complete": False, "missing": ["bill of lading"], "failing": []}
    async with SessionLocal() as db:
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        await pack.require_complete(db, deal, "buyer")
        try:
            await pack.require_complete(db, deal, "seller")
            raise AssertionError("an incomplete pack was accepted")
        except Exception as e:  # noqa: BLE001
            assert "bill of lading" in str(e)

    assert (await logistics.post(f"/admin/deals/{code}/bank-pack/buyer", json=WHY)).status_code == 403
    assert (await finance.post(f"/admin/deals/{code}/bank-pack/seller", json=WHY)).status_code == 409
    r = await finance.post(f"/admin/deals/{code}/bank-pack/buyer", json=WHY)
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert len(names) == 6 and "manifest.txt" in names and any("inspection_certificate" in n for n in names)
    manifest = zipfile.ZipFile(io.BytesIO(r.content)).read("manifest.txt").decode()
    assert f"{code}-INV-S" in manifest and "MAEU245501001" in manifest and "sha256" in manifest
    async with SessionLocal() as db:
        assert await db.scalar(select(AdminAction.reason).where(AdminAction.action == "bank_pack.downloaded")) == WHY["reason"]


async def test_each_party_sees_its_own_next_step_and_bill_of_lading(parties, admin_client, make_client):
    p = parties
    code, logistics = await _shipped(p, admin_client, make_client, seller_bl=True)

    buyer = await p["buyer_client"].get(f"/deals/{code}/timeline")
    seller = await p["seller_client"].get(f"/deals/{code}/timeline")
    assert buyer.status_code == seller.status_code == 200
    b, s = buyer.json(), seller.json()
    # The buyer's B/L number waits for the document release (CX-120); test_document_release covers after.
    assert (b["status"], b["vessel"], b["eta"], b["blNumber"]) == ("SHIPPED", "Maersk Kensington", "2027-02-27", None)
    assert s["blNumber"] == "SELLER-BL-9"
    assert "SELLER-BL-9" not in buyer.text and "MAEU245501001" not in seller.text
    assert "on the water" in b["nextStep"] and "Payment follows" in s["nextStep"]
    states = {x["status"]: x["state"] for x in b["steps"]}
    assert states["INSPECTED"] == "done" and states["SHIPPED"] == "current" and states["ARRIVED"] == "upcoming"
    assert all(x["reachedAt"] for x in b["steps"] if x["state"] != "upcoming")

    desk = (await logistics.get(f"/admin/deals/{code}/timeline")).json()
    assert desk["blNumbers"] == {"buyer": "MAEU245501001", "seller": "SELLER-BL-9"} and "record arrival" in desk["nextStep"]

    stranger = make_client()
    await signup_and_login(stranger, "nosy@othermill.in")
    assert (await stranger.get(f"/deals/{code}/timeline")).status_code == 404
