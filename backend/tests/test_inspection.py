"""Pre-shipment inspection (M5 · S11, CX-116, A-086).

Booked at least seven days ahead with the contract's agency; the server
decides pass or fail from the certificate's values; a pass is final only
with the loading numbers and the hub's retained seal; one re-inspection at
the seller's cost, then the desk may cancel."""
from __future__ import annotations

import json
import uuid
from datetime import timedelta

from conftest import PDF_BYTES
from sqlalchemy import select
from test_admin_accounts import _new_admin
from test_banking import _contracted
from test_quotes import parties  # noqa: F401  (fixture)

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.models import Deal, Sample

HUB_SEAL = "HUB-R-2207"
LOADING = {"containerNos": ["MSKU 1234565", "MSKU7654321"], "sealNos": ["SL-88101", "SL-88102"], "retainedSealNo": HUB_SEAL}


async def _in_production(p, admin_client, make_client, *, ready_in_days: int = 30):
    code = await _contracted(p, admin_client, make_client)
    _, logistics = await _new_admin(admin_client, make_client, role="logistics", email="logi@cor1x.test")
    await logistics.post(f"/admin/deals/{code}/production-started", json={"note": "Mill confirmed by phone."})
    ready = (utcnow() + timedelta(days=ready_in_days)).date().isoformat()
    r = await p["seller_client"].post(f"/deals/{code}/production-updates", json={"readyDate": ready, "note": "Milling."})
    assert r.status_code == 201, r.text
    async with SessionLocal() as db:
        deal = await db.scalar(select(Deal).where(Deal.code == code))
        db.add(Sample(id=uuid.uuid4(), deal_id=deal.id, status="split_sealed", retained_seal_no=HUB_SEAL,
                      forward_seal_no="HUB-F-2208"))
        await db.commit()
    return code, logistics


def _values(limits: list[dict], *, fail: bool = False) -> str:
    out = {l["parameterId"]: "5" for l in limits}
    if fail:
        worst = next(l for l in limits if l["operator"] == "MAX")
        out[worst["parameterId"]] = str(float(worst["value"]) + 1)
    return json.dumps(out)


async def _result(logistics, inspection_id: str, values: str):
    return await logistics.post(f"/admin/inspections/{inspection_id}/result", data={"values": values},
                                files={"file": ("sgs-cert.pdf", PDF_BYTES, "application/pdf")})


async def test_a_pass_is_confirmed_with_the_hubs_seal_and_moves_the_deal(parties, admin_client, make_client):
    p = parties
    code, logistics = await _in_production(p, admin_client, make_client)
    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    when = {"scheduledFor": (utcnow() + timedelta(days=20)).date().isoformat()}
    assert (await desk.post(f"/admin/deals/{code}/inspections", json=when)).status_code == 403
    r = await logistics.post(f"/admin/deals/{code}/inspections", json=when)
    assert r.status_code == 201, r.text
    view = r.json()
    (booked,) = view["inspections"]
    assert (booked["agency"], booked["status"], booked["attempt"]) == ("SGS", "booked", 1)
    assert (await logistics.post(f"/admin/deals/{code}/inspections", json=when)).status_code == 409  # one at a time

    # Every limit needs a value; the server decides.
    r = await logistics.post(f"/admin/inspections/{booked['id']}/result", data={"values": "{}"},
                             files={"file": ("c.pdf", PDF_BYTES, "application/pdf")})
    assert r.status_code == 400 and "Missing" in r.json()["detail"]
    r = await _result(logistics, booked["id"], _values(view["limits"]))
    done = r.json()["inspections"][0]
    assert done["status"] == "passed" and all(x["meets"] for x in done["results"])
    cert = await desk.get(f"/admin/inspections/{booked['id']}/certificate")
    assert cert.status_code == 200 and cert.content == PDF_BYTES

    # The retained seal must be the hub's.
    r = await logistics.post(f"/admin/inspections/{booked['id']}/confirm", json={**LOADING, "retainedSealNo": "HUB-R-0000"})
    assert r.status_code == 409 and "hub" in r.json()["detail"]
    r = await logistics.post(f"/admin/inspections/{booked['id']}/confirm", json=LOADING)
    assert r.status_code == 200 and r.json()["dealStatus"] == "INSPECTED"
    final = r.json()["inspections"][0]
    assert final["status"] == "confirmed" and final["containerNos"] == ["MSKU 1234565", "MSKU7654321"]


async def test_too_late_to_book(parties, admin_client, make_client):
    p = parties
    code, logistics = await _in_production(p, admin_client, make_client, ready_in_days=5)
    r = await logistics.post(f"/admin/deals/{code}/inspections",
                             json={"scheduledFor": (utcnow() + timedelta(days=4)).date().isoformat()})
    assert r.status_code == 409 and "7 days" in r.json()["detail"]


async def test_two_failures_let_the_desk_cancel(parties, admin_client, make_client):
    p = parties
    code, logistics = await _in_production(p, admin_client, make_client)
    _, desk = await _new_admin(admin_client, make_client, role="trade_desk", email="desk@cor1x.test")
    when = {"scheduledFor": (utcnow() + timedelta(days=20)).date().isoformat()}
    view = (await logistics.post(f"/admin/deals/{code}/inspections", json=when)).json()
    first = view["inspections"][0]["id"]
    r = await _result(logistics, first, _values(view["limits"], fail=True))
    assert r.json()["inspections"][0]["status"] == "failed"
    assert (await logistics.post(f"/admin/inspections/{first}/confirm", json=LOADING)).status_code == 409
    reason = {"reason": "Moisture over the limit twice."}
    assert (await desk.post(f"/admin/deals/{code}/cancel-after-inspection", json=reason)).status_code == 409

    # The re-inspection needs the seller's fee.
    assert (await logistics.post(f"/admin/deals/{code}/inspections", json=when)).status_code == 400
    r = await logistics.post(f"/admin/deals/{code}/inspections",
                             json={**when, "reinspectionFeeMinor": 4500000, "reinspectionFeeCurrency": "INR"})
    second = r.json()["inspections"][1]
    assert (second["attempt"], second["reinspectionFeeMinor"]) == (2, 4500000)
    r = await _result(logistics, second["id"], _values(view["limits"], fail=True))
    assert r.json()["canCancel"] is True
    r = await logistics.post(f"/admin/deals/{code}/inspections",
                             json={**when, "reinspectionFeeMinor": 1, "reinspectionFeeCurrency": "INR"})
    assert r.status_code == 409  # no third

    assert (await logistics.post(f"/admin/deals/{code}/cancel-after-inspection", json=reason)).status_code == 403
    r = await desk.post(f"/admin/deals/{code}/cancel-after-inspection", json=reason)
    assert r.status_code == 200 and r.json()["dealStatus"] == "CANCELLED"
