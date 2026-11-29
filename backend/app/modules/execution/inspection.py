"""Pre-shipment inspection (M5 · S11, CX-116, A-086).

Logistics books the purchase contract's agency at least seven days before
the seller's ready date, then uploads the certificate and enters what it
measured. The server, not the person, decides pass or fail against the
buyer's limits. A pass counts only when confirmed with the container and
seal numbers and the retained sample's seal, which must be the one the hub
sealed. One re-inspection is allowed, at the seller's cost; after a second
failure the desk may cancel the deal."""
from __future__ import annotations

import hashlib
import uuid
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.models.execution import Inspection, ProductionUpdate
from app.models.listing import SpecParameter
from app.models.negotiation import Sample
from app.models.rfq import Rfq
from app.modules.deals.machine import Actor, transition
from app.modules.rfq.matching import within
from app.shared.files import safe_filename

BOOK_AHEAD_DAYS = 7
MAX_CERTIFICATE_BYTES = 10 * 1024 * 1024
STORAGE_PREFIX = "inspection-certificates"


async def of_deal(db: AsyncSession, deal_id: uuid.UUID) -> list[Inspection]:
    return list(await db.scalars(select(Inspection).where(Inspection.deal_id == deal_id).order_by(Inspection.attempt)))


async def _ready_date(db: AsyncSession, deal_id: uuid.UUID) -> date:
    latest = await db.scalar(select(ProductionUpdate).where(ProductionUpdate.deal_id == deal_id)
                             .order_by(ProductionUpdate.created_at.desc()).limit(1))
    if latest is None:
        raise Conflict("The seller hasn't given a ready date yet, so the inspection can't be booked.")
    return latest.ready_date


async def _purchase_terms(db: AsyncSession, deal_id: uuid.UUID) -> dict:
    purchase = await db.scalar(select(DealDocument).where(
        DealDocument.deal_id == deal_id, DealDocument.kind == "contract", DealDocument.side == "seller",
        DealDocument.status == "effective",
    ))
    if purchase is None:
        raise Conflict("This deal has no purchase contract in effect.")
    return purchase.terms


async def book(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, scheduled_for: date,
               fee_minor: int | None, fee_currency: str | None) -> Inspection:
    """Attempt 1, or attempt 2 after a failure (with the seller's fee)."""
    if deal.status != S.IN_PRODUCTION:
        raise Conflict("Inspections are booked while the goods are in production.")
    done = await of_deal(db, deal.id)
    if any(i.status in ("booked", "passed", "confirmed") for i in done):
        raise Conflict("This deal already has an inspection booked or passed.")
    attempt = len(done) + 1
    if attempt > 2:
        raise Conflict("Only one re-inspection is allowed. The desk can now cancel the deal.")
    if attempt == 2 and not (fee_minor and fee_minor > 0 and fee_currency):
        raise BadRequest("Record the re-inspection fee the seller pays.")
    ready = await _ready_date(db, deal.id)
    today = utcnow().date()
    if attempt == 1 and today > ready - timedelta(days=BOOK_AHEAD_DAYS):
        raise Conflict(f"Book the inspection at least {BOOK_AHEAD_DAYS} days before the ready date ({ready:%d %b %Y}).")
    if scheduled_for < today:
        raise BadRequest("The inspection date can't be in the past.")
    terms = await _purchase_terms(db, deal.id)
    inspection = Inspection(
        id=uuid.uuid4(), deal_id=deal.id, attempt=attempt, agency=terms["inspection_agency"],
        inspection_point=terms["inspection_point"], scheduled_for=scheduled_for, ready_date=ready, status="booked",
        reinspection_fee_minor=fee_minor if attempt == 2 else None,
        reinspection_fee_currency=fee_currency.upper() if attempt == 2 and fee_currency else None,
        booked_by=admin_id, booked_at=utcnow(),
    )
    db.add(inspection)
    await db.flush()
    return inspection


async def limits_of(db: AsyncSession, deal: Deal) -> list[dict]:
    """The buyer's limits, by name: what the certificate is checked against."""
    rfq = await db.scalar(select(Rfq).where(Rfq.deal_id == deal.id))
    if rfq is None or not rfq.specs:
        raise Conflict("The buyer set no specification limits to inspect against.")
    names = {str(p.id): p.name for p in await db.scalars(select(SpecParameter).where(SpecParameter.category == rfq.category))}
    return [{**s, "name": names.get(s["parameter_id"], "Specification")} for s in rfq.specs]


async def _get(db: AsyncSession, inspection_id: uuid.UUID | None) -> tuple[Inspection, Deal]:
    inspection = await db.get(Inspection, inspection_id) if inspection_id else None
    if inspection is None:
        raise NotFound("Inspection not found.")
    return inspection, await db.get(Deal, inspection.deal_id)


async def record_result(db: AsyncSession, inspection_id: uuid.UUID | None, values: dict[str, str],
                        filename: str | None, content: bytes) -> Inspection:
    """The certificate and the measured values; pass or fail is worked out here."""
    inspection, deal = await _get(db, inspection_id)
    if inspection.status != "booked":
        raise Conflict("This inspection already has its result.")
    if not content:
        raise BadRequest("Upload the inspection certificate.")
    if len(content) > MAX_CERTIFICATE_BYTES:
        raise PayloadTooLarge(f"File too large. Max {MAX_CERTIFICATE_BYTES // (1024 * 1024)} MB.")
    ftype = detect(content)
    if ftype is None or ftype not in DOCUMENT_TYPES:
        raise UnsupportedMediaType("Only PDF, JPG, PNG or WEBP files are accepted.")
    limits = await limits_of(db, deal)
    given = {k.strip().lower(): (v or "").strip() for k, v in values.items()}
    missing = [l["name"] for l in limits if not given.get(l["parameter_id"])]
    if missing:
        raise BadRequest("Enter the certificate's value for each specification. Missing: " + ", ".join(missing) + ".")
    results = [
        {"parameter_id": l["parameter_id"], "name": l["name"], "value": given[l["parameter_id"]], "limit": l["value"],
         "operator": l["operator"], "meets": within(given[l["parameter_id"]], l["value"], l["operator"])}
        for l in limits
    ]
    key = f"{STORAGE_PREFIX}/{deal.id}/{uuid.uuid4().hex}.{ftype.ext}"
    await get_storage().save(content, key, ftype.mime)
    inspection.certificate_key, inspection.certificate_sha256 = key, hashlib.sha256(content).hexdigest()
    inspection.certificate_filename = safe_filename(filename, default=f"inspection.{ftype.ext}")[:300]
    inspection.results, inspection.resulted_at = results, utcnow()
    inspection.status = "passed" if all(r["meets"] for r in results) else "failed"
    return inspection


def _numbers(values: list[str], what: str) -> list[str]:
    cleaned = [" ".join(v.split()).upper() for v in values if v and v.strip()]
    if not cleaned:
        raise BadRequest(f"Enter the {what}.")
    if len(set(cleaned)) != len(cleaned):
        raise BadRequest(f"A {what[:-1]} is listed twice.")
    return cleaned


async def confirm(db: AsyncSession, admin_id: uuid.UUID, inspection_id: uuid.UUID | None, container_nos: list[str],
                  seal_nos: list[str], retained_seal_no: str) -> tuple[Inspection, Deal]:
    """A pass becomes final with the loading numbers and the retained seal
    (IN_PRODUCTION → INSPECTED)."""
    inspection, deal = await _get(db, inspection_id)
    if inspection.status != "passed":
        raise Conflict("Only a passed inspection can be confirmed.")
    hub_seals = set(await db.scalars(select(Sample.retained_seal_no).where(
        Sample.deal_id == deal.id, Sample.retained_seal_no.is_not(None))))
    if not hub_seals:
        raise Conflict("No sample was sealed at the hub for this deal, so the inspection can't be confirmed.")
    retained = " ".join(retained_seal_no.split())
    if retained not in hub_seals:
        raise Conflict("The retained sample's seal number doesn't match the one sealed at the hub.")
    inspection.container_nos = _numbers(container_nos, "container numbers")
    inspection.seal_nos = _numbers(seal_nos, "seal numbers")
    inspection.retained_seal_no, inspection.status, inspection.confirmed_at = retained, "confirmed", utcnow()
    transition(db, deal, S.INSPECTED, actor=Actor.admin(admin_id), details={"inspection": str(inspection.id)})
    return inspection, deal


async def cancel_after_failures(db: AsyncSession, admin_id: uuid.UUID, deal: Deal, reason: str) -> None:
    """The desk ends a deal whose goods failed inspection twice."""
    failed = [i for i in await of_deal(db, deal.id) if i.status == "failed"]
    if len(failed) < 2:
        raise Conflict("A deal can be cancelled here only after a second failed inspection.")
    transition(db, deal, S.CANCELLED, actor=Actor.admin(admin_id), reason=reason)


async def certificate(db: AsyncSession, inspection_id: uuid.UUID | None) -> tuple[Inspection, bytes]:
    inspection, _ = await _get(db, inspection_id)
    if not inspection.certificate_key:
        raise NotFound("No certificate has been uploaded for this inspection.")
    return inspection, await get_storage().open(inspection.certificate_key)
