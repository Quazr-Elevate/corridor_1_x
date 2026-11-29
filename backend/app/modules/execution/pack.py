"""The bank-presentable document pack (M5 · S11, CX-118, A-086).

Before a payment leg is instructed, the AD bank has to satisfy itself from
the invoice, packing list, transport and insurance documents. This module
says whether a leg's set is complete and every check passed, and builds the
pack finance hands to the bank: the files and a manifest of their SHA-256s.
S12's payouts call ``require_complete`` before anything is instructed."""
from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict
from app.integrations.storage import get_storage
from app.models.deal import Deal
from app.models.execution import Inspection
from app.modules.execution import shipping

#: What each leg's pack holds besides the inspection certificate.
REQUIRED = {
    "buyer": ("commercial_invoice", "packing_list", "bill_of_lading", "insurance"),
    "seller": ("commercial_invoice", "packing_list", "bill_of_lading"),
}
LABELS = {
    "commercial_invoice": "commercial invoice", "packing_list": "packing list", "bill_of_lading": "bill of lading",
    "insurance": "insurance certificate", "inspection_certificate": "inspection certificate",
}


@dataclass(frozen=True)
class PackStatus:
    leg: str
    complete: bool
    missing: list[str]
    failing: list[str]


async def _inspection(db: AsyncSession, deal_id) -> Inspection | None:
    return await db.scalar(select(Inspection).where(Inspection.deal_id == deal_id, Inspection.status == "confirmed"))


async def status(db: AsyncSession, deal: Deal, leg: str) -> PackStatus:
    docs = {d.kind: d for d in await shipping.documents_of(db, deal.id, leg=leg)}
    missing = [LABELS[k] for k in REQUIRED[leg] if k not in docs]
    if await _inspection(db, deal.id) is None:
        missing.append(LABELS["inspection_certificate"])
    failing = [LABELS[k] for k in REQUIRED[leg] if k in docs and not docs[k].passed]
    return PackStatus(leg, not missing and not failing, missing, failing)


async def require_complete(db: AsyncSession, deal: Deal, leg: str) -> None:
    """Refuse to instruct a payment leg whose documents aren't all in and passing."""
    s = await status(db, deal, leg)
    if not s.complete:
        parts = ([f"missing {', '.join(s.missing)}"] if s.missing else []) + \
                ([f"failing checks on {', '.join(s.failing)}"] if s.failing else [])
        raise Conflict(f"The {leg}'s document pack isn't complete: {'; '.join(parts)}.")


async def build(db: AsyncSession, deal: Deal, leg: str) -> bytes:
    """A zip of the leg's documents, the inspection certificate and a manifest."""
    await require_complete(db, deal, leg)
    out, lines = io.BytesIO(), [f"Document pack for deal {deal.code}, {leg}'s leg", ""]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for n, kind in enumerate(REQUIRED[leg], start=1):
            doc, data, filename = await shipping.document(db, None, leg=leg, deal_id=deal.id, kind=kind)
            name = f"{n:02d}-{kind}-{filename}"
            z.writestr(name, data)
            lines.append(f"{name}  {doc.number}  sha256 {doc.content_sha256}")
        inspection = await _inspection(db, deal.id)
        data = await get_storage().open(inspection.certificate_key)
        name = f"{len(REQUIRED[leg]) + 1:02d}-inspection_certificate-{inspection.certificate_filename}"
        z.writestr(name, data)
        lines.append(f"{name}  {inspection.agency}  sha256 {inspection.certificate_sha256}")
        z.writestr("manifest.txt", "\n".join(lines) + "\n")
    return out.getvalue()
