"""Shipment and the document set (M5 · S11, CX-117, A-086).

Booked in Corridor One X's name; each leg's invoice and packing list
generated from one source; the B/L and insurance checked on the way in;
nothing ships until every document passes; each party sees its own leg only."""
from __future__ import annotations

import json
from datetime import timedelta

from conftest import PDF_BYTES
from test_inspection import LOADING, _in_production, _result, _values
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.config import settings
from app.core.time import utcnow

SALES_VALUE = 41_580_000_00  # ₹83,160 × 500 MT
BOOKING = {"carrier": "Maersk", "bookingRef": "MAEU-245501", "vessel": "Maersk Kensington", "voyage": "247W",
           "portOfLoading": "Mundra", "portOfDischarge": "Jebel Ali", "etd": "2027-02-20", "eta": "2027-02-27"}
CORRIDOR = settings.corridor_legal_name
GOOD_BL = {"number": "MAEU245501001", "shipper": CORRIDOR, "consignee": "To order", "notifyParty": CORRIDOR,
           "vessel": "Maersk Kensington", "onBoardDate": "2027-02-20",
           "containerNos": LOADING["containerNos"], "sealNos": LOADING["sealNos"]}


def _snake(d: dict) -> dict:
    return {"".join("_" + c.lower() if c.isupper() else c for c in k): v for k, v in d.items()}


async def _inspected(p, admin_client, make_client):
    code, logistics = await _in_production(p, admin_client, make_client)
    when = {"scheduledFor": (utcnow() + timedelta(days=20)).date().isoformat()}
    view = (await logistics.post(f"/admin/deals/{code}/inspections", json=when)).json()
    iid = view["inspections"][0]["id"]
    await _result(logistics, iid, _values(view["limits"]))
    assert (await logistics.post(f"/admin/inspections/{iid}/confirm", json=LOADING)).json()["dealStatus"] == "INSPECTED"
    return code, logistics


async def _upload(logistics, code, kind, leg, fields):
    return await logistics.post(f"/admin/deals/{code}/shipping-documents",
                                data={"kind": kind, "leg": leg, "fields": json.dumps(_snake(fields))},
                                files={"file": (f"{kind}.pdf", PDF_BYTES, "application/pdf")})


async def test_documents_are_generated_checked_and_gate_shipment(parties, admin_client, make_client):
    p = parties
    code, logistics = await _inspected(p, admin_client, make_client)
    url = f"/admin/deals/{code}"
    assert (await logistics.post(f"{url}/shipping-documents/generate")).status_code == 409  # no booking yet
    r = await logistics.put(f"{url}/shipment", json=BOOKING)
    assert r.status_code == 200 and r.json()["bookedInNameOf"] == CORRIDOR

    view = (await logistics.post(f"{url}/shipping-documents/generate")).json()
    generated = {(d["kind"], d["leg"]): d for d in view["documents"]}
    assert set(generated) == {("commercial_invoice", "buyer"), ("packing_list", "buyer"),
                              ("commercial_invoice", "seller"), ("packing_list", "seller")}
    assert generated[("commercial_invoice", "buyer")]["number"] == f"{code}-INV-S"
    invoice = (await logistics.get(f"/admin/shipping-documents/{generated[('commercial_invoice', 'buyer')]['id']}/file")).text
    assert "INR 41,580,000.00" in invoice and CORRIDOR in invoice and "MSKU 1234565" in invoice
    packing = (await logistics.get(f"/admin/shipping-documents/{generated[('packing_list', 'seller')]['id']}/file")).text
    assert "SL-88101" in packing and "SL-88102" in packing

    # A B/L that names the seller as shipper, misses a container and shipped late fails its checks.
    bad = {**GOOD_BL, "shipper": "Someone Else Exports", "containerNos": LOADING["containerNos"][:1],
           "onBoardDate": "2027-04-01"}
    r = await _upload(logistics, code, "bill_of_lading", "buyer", bad)
    assert r.status_code == 201
    bl = next(d for d in r.json()["documents"] if d["kind"] == "bill_of_lading")
    assert not bl["passed"] and {c["rule"] for c in bl["checks"] if not c["passed"]} == {"shipper", "containers", "on_board_date"}
    # Under-insured: 105 % of the invoice.
    r = await _upload(logistics, code, "insurance", "buyer",
                      {"number": "POL-77", "insurer": "ICICI Lombard", "insuredAmountMinor": SALES_VALUE * 105 // 100, "currency": "INR"})
    ins = next(d for d in r.json()["documents"] if d["kind"] == "insurance")
    assert not ins["passed"]
    r = await logistics.post(f"{url}/shipped")
    assert r.status_code == 409 and "Corridor One X" in r.json()["detail"]

    # Put right: both pass and the deal ships.
    await _upload(logistics, code, "bill_of_lading", "buyer", GOOD_BL)
    await _upload(logistics, code, "insurance", "buyer",
                  {"number": "POL-78", "insurer": "ICICI Lombard", "insuredAmountMinor": SALES_VALUE * 110 // 100, "currency": "INR"})
    r = await logistics.post(f"{url}/shipped")
    assert r.status_code == 200 and r.json()["dealStatus"] == "SHIPPED" and r.json()["shippedAt"]
    assert (await logistics.put(f"{url}/shipment", json=BOOKING)).status_code == 409  # frozen once shipped


async def test_each_party_sees_only_its_own_leg(parties, admin_client, make_client):
    p = parties
    code, logistics = await _inspected(p, admin_client, make_client)
    await logistics.put(f"/admin/deals/{code}/shipment", json=BOOKING)
    await logistics.post(f"/admin/deals/{code}/shipping-documents/generate")
    await _upload(logistics, code, "bill_of_lading", "buyer", GOOD_BL)
    await _upload(logistics, code, "bill_of_lading", "seller", {**GOOD_BL, "number": "SELLER-BL-9", "shipper": "Mill"})

    buyer_docs = (await p["buyer_client"].get(f"/deals/{code}/shipping-documents")).json()["items"]
    seller_docs = (await p["seller_client"].get(f"/deals/{code}/shipping-documents")).json()["items"]
    # The buyer's B/L is withheld until the documents are released (CX-120, A-087).
    assert {d["number"] for d in buyer_docs} == {f"{code}-INV-S", f"{code}-PL-S"}
    assert {d["number"] for d in seller_docs} == {f"{code}-INV-P", f"{code}-PL-P", "SELLER-BL-9"}
    # The other leg's document is not found, not forbidden.
    seller_bl = next(d for d in seller_docs if d["kind"] == "bill_of_lading")
    assert (await p["buyer_client"].get(f"/deals/{code}/shipping-documents/{seller_bl['id']}/file")).status_code == 404
    own = next(d for d in buyer_docs if d["kind"] == "commercial_invoice")
    r = await p["buyer_client"].get(f"/deals/{code}/shipping-documents/{own['id']}/file")
    assert r.status_code == 200 and CORRIDOR in r.text


async def test_details_are_typed_and_only_the_known_ones(parties, admin_client, make_client):
    p = parties
    code, logistics = await _inspected(p, admin_client, make_client)
    r = await _upload(logistics, code, "bill_of_lading", "buyer", {**GOOD_BL, "onBoardDate": "20/02/2027"})
    assert r.status_code == 400 and "YYYY-MM-DD" in r.json()["detail"]
    r = await _upload(logistics, code, "bill_of_lading", "buyer", {**GOOD_BL, "freightPaid": "yes"})
    assert r.status_code == 400
    r = await _upload(logistics, code, "commercial_invoice", "buyer", {"number": "X"})
    assert r.status_code == 400
