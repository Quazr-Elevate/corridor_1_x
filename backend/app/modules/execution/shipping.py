"""Shipment and the document set (M5 · S11, CX-117, A-086).

The booking is in Corridor One X's name. Each leg gets its own commercial
invoice and packing list, generated from one source (the leg's contract
and the confirmed inspection), so the two legs can't disagree on goods,
containers or seals. The bill of lading and insurance certificate are
uploaded with what logistics reads off them, and checked:

* the buyer's B/L names Corridor One X as shipper and notify party;
* every B/L carries exactly the inspection's containers and seals, and was
  shipped on board inside the sales contract's window;
* the insurance covers at least 110 % of the sales invoice, in its currency.

A document belongs to one leg and is shown to that leg's party only."""
from __future__ import annotations

import hashlib
import uuid
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import (
    BadRequest,
    Conflict,
    NotFound,
    PayloadTooLarge,
    UnsupportedMediaType,
)
from app.core.time import utcnow
from app.integrations.storage import DOCUMENT_TYPES, detect, get_storage
from app.models.contract import DealDocument
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.execution import Inspection, Shipment, ShippingDocument
from app.modules.contracts import render
from app.modules.deals.machine import Actor, transition
from app.modules.masking import service as masking
from app.shared.files import safe_filename

MAX_FILE_BYTES = 10 * 1024 * 1024
STORAGE_PREFIX = "shipping-documents"
UPLOADED_KINDS = ("bill_of_lading", "insurance")
INSURANCE_PCT = 110
#: Documents logistics may still change: before the goods are on their way.
EDITABLE = frozenset({S.IN_PRODUCTION, S.INSPECTED})

INVOICE = """COMMERCIAL INVOICE {{ number }}
Deal {{ deal_code }} · {{ today }}

Seller: {{ seller.legal_name }}{% if seller.address %}, {{ seller.address }}{% endif %}
Buyer: {{ buyer.legal_name }}{% if buyer.address %}, {{ buyer.address }}{% endif %}

Goods: {{ t.product }}{% if t.packaging %}, packed in {{ t.packaging }}{% endif %}
Quantity: {{ t.quantity }} {{ t.unit }}
Unit price: {{ price }} per {{ t.unit }}, {{ t.incoterm }}
Invoice value: {{ value }}
Shipment: {{ shipment.port_of_loading }} to {{ shipment.port_of_discharge }}, {{ shipment.vessel }} voyage {{ shipment.voyage }}
Containers: {{ containers }}
Contract: {{ contract_ref }}
"""

PACKING_LIST = """PACKING LIST {{ number }}
Deal {{ deal_code }} · {{ today }}

Shipper: {{ seller.legal_name }}
Consignee: {{ buyer.legal_name }}

Goods: {{ t.product }}{% if t.packaging %}, packed in {{ t.packaging }}{% endif %}
Total quantity: {{ t.quantity }} {{ t.unit }}
Vessel: {{ shipment.vessel }} voyage {{ shipment.voyage }}, {{ shipment.port_of_loading }} to {{ shipment.port_of_discharge }}
{% for c in lines %}Container {{ c.container }} · seal {{ c.seal }}
{% endfor %}Inspected by {{ inspection.agency }} at {{ inspection.inspection_point }}; certificate on file.
"""


@dataclass(frozen=True)
class Party:
    legal_name: str
    address: str | None


def _norm(value: str | None) -> str:
    return " ".join((value or "").split()).casefold()


def _money(minor: int, currency: str) -> str:
    return f"{currency} {minor / 100:,.2f}"


async def shipment_of(db: AsyncSession, deal_id: uuid.UUID) -> Shipment | None:
    return await db.scalar(select(Shipment).where(Shipment.deal_id == deal_id))


async def documents_of(db: AsyncSession, deal_id: uuid.UUID, leg: str | None = None) -> list[ShippingDocument]:
    stmt = select(ShippingDocument).where(ShippingDocument.deal_id == deal_id)
    if leg:
        stmt = stmt.where(ShippingDocument.leg == leg)
    return list(await db.scalars(stmt.order_by(ShippingDocument.leg, ShippingDocument.kind)))


async def _contracts(db: AsyncSession, deal_id: uuid.UUID) -> dict[str, DealDocument]:
    rows = await db.scalars(select(DealDocument).where(
        DealDocument.deal_id == deal_id, DealDocument.kind == "contract", DealDocument.status == "effective"))
    found = {d.side: d for d in rows}
    if set(found) != {"buyer", "seller"}:
        raise Conflict("This deal needs both contracts in effect.")
    return found


async def _confirmed_inspection(db: AsyncSession, deal_id: uuid.UUID) -> Inspection:
    found = await db.scalar(select(Inspection).where(Inspection.deal_id == deal_id, Inspection.status == "confirmed"))
    if found is None:
        raise Conflict("Confirm the inspection first: the documents carry its containers and seals.")
    return found


def _editable(deal: Deal) -> None:
    if deal.status not in EDITABLE:
        raise Conflict("The shipment can be changed only before the goods ship.")


async def book(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, details: dict) -> Shipment:
    """Record or correct the booking, always in Corridor One X's name."""
    _editable(deal)
    if details["eta"] < details["etd"]:
        raise BadRequest("The arrival date can't be before departure.")
    shipment = await shipment_of(db, deal.id) or Shipment(id=uuid.uuid4(), deal_id=deal.id)
    for key, value in details.items():
        setattr(shipment, key, value)
    shipment.booked_in_name_of, shipment.booked_by = settings.corridor_legal_name, admin_id
    db.add(shipment)
    await db.flush()
    return shipment


async def generate(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> list[ShippingDocument]:
    """Each leg's invoice and packing list, from its contract and the
    inspection. Generating again replaces them (before shipment)."""
    if deal.status != S.INSPECTED:
        raise Conflict("Invoices and packing lists are generated once the inspection is confirmed.")
    shipment = await shipment_of(db, deal.id)
    if shipment is None:
        raise Conflict("Record the shipment booking first.")
    inspection = await _confirmed_inspection(db, deal.id)
    contracts = await _contracts(db, deal.id)
    corridor = Party(settings.corridor_legal_name, settings.corridor_address)
    out = []
    for leg, contract in contracts.items():
        party_id = deal.buyer_business_id if leg == "buyer" else deal.seller_business_id
        other_id = deal.seller_business_id if leg == "buyer" else deal.buyer_business_id
        doc_party = await masking.party_for_document(db, party_id)
        party = Party(doc_party.legal_name, doc_party.address)
        # The buy leg: Corridor One X sells to the buyer. The sell leg: the seller sells to Corridor One X.
        seller, buyer = (corridor, party) if leg == "buyer" else (party, corridor)
        suffix = "S" if leg == "buyer" else "P"
        t = contract.terms
        context = {
            "deal_code": deal.code, "today": utcnow().date().isoformat(), "seller": seller, "buyer": buyer, "t": t,
            "price": _money(int(t["price_minor"]), t["currency"]), "value": _money(contract.value_minor, contract.currency),
            "shipment": shipment, "inspection": inspection, "containers": ", ".join(inspection.container_nos),
            "lines": [{"container": c, "seal": s} for c, s in zip(inspection.container_nos, inspection.seal_nos)],
            "contract_ref": f"{deal.code}-{'SC' if leg == 'buyer' else 'PC'}",
        }
        markers = await masking.identity_markers(db, other_id)
        for kind, template, prefix in (("commercial_invoice", INVOICE, "INV"), ("packing_list", PACKING_LIST, "PL")):
            number = f"{deal.code}-{prefix}-{suffix}"
            body = render.render(template, {**context, "number": number})
            render.lint(body, markers)
            out.append(await _store(db, deal, kind, leg, admin_id, number=number, source="generated", body=body,
                                    content_sha256=render.sha256(body)))
    return out


async def _store(db: AsyncSession, deal: Deal, kind: str, leg: str, admin_id: uuid.UUID, **values) -> ShippingDocument:
    existing = await db.scalar(select(ShippingDocument).where(
        ShippingDocument.deal_id == deal.id, ShippingDocument.kind == kind, ShippingDocument.leg == leg))
    doc = existing or ShippingDocument(id=uuid.uuid4(), deal_id=deal.id, kind=kind, leg=leg)
    doc.body = doc.storage_key = doc.filename = doc.fields = doc.checks = None
    doc.passed = True
    for key, value in values.items():
        setattr(doc, key, value)
    doc.created_by, doc.created_at = admin_id, utcnow()
    db.add(doc)
    await db.flush()
    return doc


def _check(rule: str, passed: bool, message: str) -> dict:
    return {"rule": rule, "passed": passed, "message": message}


def _numbers(values) -> set[str]:
    return {" ".join(str(v).split()).upper() for v in values or []}


async def validate(db: AsyncSession, deal: Deal, kind: str, leg: str, fields: dict) -> list[dict]:
    """The rules for an uploaded B/L or insurance certificate."""
    contracts = await _contracts(db, deal.id)
    corridor = _norm(settings.corridor_legal_name)
    checks = []
    if kind == "bill_of_lading":
        inspection = await _confirmed_inspection(db, deal.id)
        if leg == "buyer":
            checks.append(_check("shipper", _norm(fields.get("shipper")) == corridor,
                                 "The shipper must be Corridor One X."))
            checks.append(_check("notify_party", _norm(fields.get("notify_party")) == corridor,
                                 "The notify party must be Corridor One X."))
        checks.append(_check("containers", _numbers(fields.get("container_nos")) == _numbers(inspection.container_nos),
                             "The containers must be exactly the ones the inspection sealed."))
        checks.append(_check("seals", _numbers(fields.get("seal_nos")) == _numbers(inspection.seal_nos),
                             "The seals must be exactly the inspection's."))
        sales = contracts["buyer"].terms
        on_board = fields.get("on_board_date")
        inside = bool(on_board) and date.fromisoformat(str(sales["shipment_from"])) <= date.fromisoformat(str(on_board)) \
            <= date.fromisoformat(str(sales["shipment_to"]))
        checks.append(_check("on_board_date", inside,
                             f"Shipped on board must fall between {sales['shipment_from']} and {sales['shipment_to']}."))
    else:
        if leg != "buyer":
            raise BadRequest("Insurance is recorded on the buyer's leg.")
        sales = contracts["buyer"]
        same = fields.get("currency") == sales.currency
        amount = int(fields.get("insured_amount_minor") or 0)
        checks.append(_check("currency", same, f"Insure in the invoice currency, {sales.currency}."))
        checks.append(_check("cover", same and amount * 100 >= sales.value_minor * INSURANCE_PCT,
                             f"Cover must be at least {INSURANCE_PCT} % of the sales invoice "
                             f"({_money(-(-sales.value_minor * INSURANCE_PCT // 100), sales.currency)})."))
    return checks


def clean_fields(kind: str, fields: dict) -> dict:
    """Typed, trimmed details, or a 400 naming what's wrong."""
    out = {}
    for key, value in fields.items():
        if key in ("container_nos", "seal_nos"):
            if not isinstance(value, list) or not all(isinstance(v, str) and 0 < len(v.strip()) <= 40 for v in value):
                raise BadRequest(f"List the {key.replace('_nos', '')} numbers.")
            out[key] = [" ".join(v.split()) for v in value]
        elif key == "on_board_date":
            try:
                out[key] = date.fromisoformat(str(value)).isoformat()
            except ValueError:
                raise BadRequest("Enter the on-board date as YYYY-MM-DD.") from None
        elif key == "insured_amount_minor":
            if isinstance(value, bool) or not isinstance(value, int) or not 0 < value < 10**15:
                raise BadRequest("Enter the insured amount in minor units (paise, fils, cents).")
            out[key] = value
        else:
            if not isinstance(value, str) or len(value.strip()) > 200:
                raise BadRequest(f"Check the {key.replace('_', ' ')}.")
            out[key] = " ".join(value.split())
    if kind == "insurance" and out.get("currency") is not None:
        out["currency"] = out["currency"].upper()
    return out


async def upload(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, kind: str, leg: str, fields: dict,
                 filename: str | None, content: bytes) -> ShippingDocument:
    """A B/L or insurance certificate with what it says; checked on the way in."""
    _editable(deal)
    if kind not in UPLOADED_KINDS:
        raise BadRequest("Upload a bill of lading or an insurance certificate; invoices and packing lists are generated.")
    if not content:
        raise BadRequest("Choose the file to upload.")
    if len(content) > MAX_FILE_BYTES:
        raise PayloadTooLarge(f"File too large. Max {MAX_FILE_BYTES // (1024 * 1024)} MB.")
    ftype = detect(content)
    if ftype is None or ftype not in DOCUMENT_TYPES:
        raise UnsupportedMediaType("Only PDF, JPG, PNG or WEBP files are accepted.")
    fields = clean_fields(kind, fields)
    number = fields.get("number") or ""
    if not number:
        raise BadRequest("Enter the document's number.")
    checks = await validate(db, deal, kind, leg, fields)
    key = f"{STORAGE_PREFIX}/{deal.id}/{uuid.uuid4().hex}.{ftype.ext}"
    await get_storage().save(content, key, ftype.mime)
    return await _store(
        db, deal, kind, leg, admin_id, number=number[:60], source="uploaded", storage_key=key,
        filename=safe_filename(filename, default=f"{kind}.{ftype.ext}")[:300],
        content_sha256=hashlib.sha256(content).hexdigest(), fields=fields, checks=checks,
        passed=all(c["passed"] for c in checks),
    )


REQUIRED_TO_SHIP = (
    ("commercial_invoice", "buyer"), ("packing_list", "buyer"), ("commercial_invoice", "seller"),
    ("packing_list", "seller"), ("bill_of_lading", "buyer"), ("insurance", "buyer"),
)


async def mark_shipped(db: AsyncSession, admin_id: uuid.UUID, deal: Deal) -> Shipment:
    """INSPECTED → SHIPPED, only with every document in and every check passed."""
    if deal.status != S.INSPECTED:
        raise Conflict("Only an inspected deal can ship.")
    shipment = await shipment_of(db, deal.id)
    if shipment is None:
        raise Conflict("Record the shipment booking first.")
    docs = {(d.kind, d.leg): d for d in await documents_of(db, deal.id)}
    missing = [f"{k.replace('_', ' ')} ({l}'s leg)" for k, l in REQUIRED_TO_SHIP if (k, l) not in docs]
    if missing:
        raise Conflict("Still needed before shipment: " + ", ".join(missing) + ".")
    failed = [c["message"] for d in docs.values() if not d.passed for c in d.checks or [] if not c["passed"]]
    if failed:
        raise Conflict("The documents don't pass yet: " + " ".join(failed))
    shipment.shipped_at = utcnow()
    transition(db, deal, S.SHIPPED, actor=Actor.admin(admin_id), details={"vessel": shipment.vessel})
    return shipment


async def document(db: AsyncSession, document_id: uuid.UUID | None, *, leg: str | None = None,
                   deal_id: uuid.UUID | None = None, kind: str | None = None) -> tuple[ShippingDocument, bytes, str]:
    """A document's content and file name, by id or by deal, leg and kind. A
    party asks with its own leg and deal; anything else is not found."""
    if document_id is None and kind and leg and deal_id:
        doc = await db.scalar(select(ShippingDocument).where(
            ShippingDocument.deal_id == deal_id, ShippingDocument.leg == leg, ShippingDocument.kind == kind))
    else:
        doc = await db.get(ShippingDocument, document_id) if document_id else None
    if doc is None or (leg and doc.leg != leg) or (deal_id and doc.deal_id != deal_id):
        raise NotFound("Document not found.")
    if doc.source == "generated":
        return doc, doc.body.encode("utf-8"), f"{doc.number}.txt"
    return doc, await get_storage().open(doc.storage_key), doc.filename or doc.number
