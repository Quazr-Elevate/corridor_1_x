"""Data retention (M6 · S14, CX-057, CX-015, A-088, A-090).

Closing an account keeps its KYB documents (the files and the encrypted
numbers) for ``kyb_retention_years`` after the closure, then this job
deletes them, with the listing certificates of the same company. Branding
and product photos are marketing, not records, so they go at the first run
after the closure. Trade records (contracts, shipping documents,
inspection certificates, claim evidence) belong to Corridor One X's deals
and aren't touched here.

Orphaned files (a file in a managed folder that no row points at, such as
an upload whose request failed) are deleted once older than a day. Nothing
outside ``MANAGED`` is ever listed or deleted: the security-log archive in
particular has its own retention.

Rows are deleted and committed first, files after; a file that can't be
deleted is counted, and as an orphan the next run tries it again. Every run
writes a ``retention_runs`` row. The job runs at most once in ``EVERY``."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import ensure_aware, utcnow
from app.integrations.storage import get_storage
from app.integrations.storage.base import StorageError
from app.models.business import Business
from app.models.business_document import BusinessDocument
from app.models.execution import ClaimEvidence, Inspection, ShippingDocument
from app.models.listing import ProductCertificate
from app.models.product import Product
from app.models.retention import RetentionRun
from app.modules.catalog.service import PHOTO_URL_PREFIX, photo_key
from app.modules.rfq.service import setting

log = logging.getLogger("app.retention")

MANAGED = ("verification", "listing-certificates", "products", "branding", "claim-evidence", "shipping-documents",
           "inspection-certificates")
ORPHAN_AGE = timedelta(days=1)
EVERY = timedelta(hours=20)


async def referenced_keys(db: AsyncSession) -> set[str]:
    """Every storage key a row points at."""
    keys: set[str] = set()
    for column in (BusinessDocument.storage_key, ProductCertificate.storage_key, Business.logo_key,
                   Business.banner_key, ClaimEvidence.storage_key, ShippingDocument.storage_key,
                   Inspection.certificate_key):
        keys.update(k for k in await db.scalars(select(column).where(column.is_not(None))) if k)
    for photos in await db.scalars(select(Product.photos)):
        for url in photos or []:
            key = photo_key(url[len(PHOTO_URL_PREFIX):]) if url.startswith(PHOTO_URL_PREFIX) else None
            if key:
                keys.add(key)
    return keys


async def _delete_files(keys: list[str]) -> int:
    errors = 0
    storage = get_storage()
    for key in keys:
        try:
            await storage.delete(key)
        except StorageError:
            errors += 1
    return errors


async def due(db: AsyncSession, now: datetime) -> bool:
    last = await db.scalar(select(RetentionRun.started_at).order_by(RetentionRun.started_at.desc()).limit(1))
    return last is None or ensure_aware(last) <= now - EVERY


async def run(db: AsyncSession, now: datetime | None = None, *, force: bool = False) -> RetentionRun | None:
    """One clean-up run, or None when the last one was too recent."""
    now = now or utcnow()
    if not force and not await due(db, now):
        return None
    years = int(await setting(db, "kyb_retention_years"))
    record = RetentionRun(id=uuid.uuid4(), started_at=now, kyb_retention_years=years)
    db.add(record)
    files: list[str] = []

    # Closed accounts' branding and photos go at once.
    closed = list(await db.scalars(select(Business).where(Business.deleted_at.is_not(None))))
    for b in closed:
        for attr in ("logo_key", "banner_key"):
            if getattr(b, attr):
                files.append(getattr(b, attr))
                setattr(b, attr, None)
                record.branding_cleared += 1
    for p in await db.scalars(select(Product).where(Product.business_id.in_([b.id for b in closed]))):
        if p.photos:
            files.extend(k for k in (photo_key(u[len(PHOTO_URL_PREFIX):]) for u in p.photos
                                     if u.startswith(PHOTO_URL_PREFIX)) if k)
            p.photos = []
            record.photos_cleared += 1

    # KYB and listing certificates go once the retention has passed.
    cutoff = now - timedelta(days=365 * years)
    expired = [b.id for b in closed if ensure_aware(b.deleted_at) <= cutoff]
    if expired:
        for doc in await db.scalars(select(BusinessDocument).where(BusinessDocument.business_id.in_(expired))):
            if doc.storage_key:
                files.append(doc.storage_key)
            await db.delete(doc)
            record.kyb_documents_deleted += 1
        certs = await db.scalars(select(ProductCertificate).join(Product, Product.id == ProductCertificate.product_id)
                                 .where(Product.business_id.in_(expired)))
        for cert in certs:
            files.append(cert.storage_key)
            await db.delete(cert)
            record.certificates_deleted += 1
    await db.commit()
    record.file_errors = await _delete_files(files)

    # Orphans: in a managed folder, a day old, and no row points at them.
    referenced = await referenced_keys(db)
    storage = get_storage()
    orphans = []
    for prefix in MANAGED:
        try:
            listed = await storage.list_objects(prefix)
        except NotImplementedError:
            record.note = f"The {storage.name} storage can't list files yet; orphans weren't checked."
            break
        orphans.extend(o.key for o in listed if o.key not in referenced and o.modified_at <= now - ORPHAN_AGE)
    errors = await _delete_files(orphans)
    record.orphans_deleted = len(orphans) - errors
    record.file_errors += errors
    record.finished_at = utcnow()
    await db.commit()
    log.info(
        "retention_run years=%s kyb_documents=%s certificates=%s branding=%s photos=%s orphans=%s file_errors=%s",
        years, record.kyb_documents_deleted, record.certificates_deleted, record.branding_cleared,
        record.photos_cleared, record.orphans_deleted, record.file_errors,
    )
    return record


async def recent(db: AsyncSession, limit: int = 30) -> list[RetentionRun]:
    return list(await db.scalars(select(RetentionRun).order_by(RetentionRun.started_at.desc()).limit(limit)))
