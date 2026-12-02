"""Data retention (M6 · S14, CX-057, CX-015, A-088, A-090).

Closing an account keeps its KYB documents until the retention ends but
frees their numbers; the clean-up clears branding at once, KYB after the
retention, and orphaned files a day old in managed folders only; every run
is recorded, and the job runs at most once a day."""
from __future__ import annotations

import os
import uuid
from datetime import timedelta

from conftest import PDF_BYTES, png_bytes, signup_and_login
from sqlalchemy import select, update
from test_admin_accounts import _new_admin

from app.core.db import SessionLocal
from app.core.time import utcnow
from app.integrations.storage import get_storage
from app.models import Business, BusinessDocument, User
from app.models.business_document import DocStatus
from app.modules.retention import service as retention


async def _store(key: str, data: bytes, *, age: timedelta = timedelta(0)) -> str:
    storage = get_storage()
    await storage.save(data, key, "application/pdf")
    if age:
        when = (utcnow() - age).timestamp()
        os.utime(storage.root / key, (when, when))
    return key


async def _exists(key: str) -> bool:
    return await get_storage().exists(key)


async def _run(now=None, force=True):
    async with SessionLocal() as db:
        return await retention.run(db, now, force=force)


async def test_a_closed_accounts_kyb_stays_until_the_retention_ends(client, make_client, admin_client):
    me = await signup_and_login(client, "closing@kaverifoods.in")
    async with SessionLocal() as db:
        business_id = await db.scalar(select(User.business_id).where(User.id == uuid.UUID(me["userId"])))
        doc_key = await _store(f"verification/{business_id}/{uuid.uuid4().hex}.pdf", PDF_BYTES)
        logo_key = await _store(f"branding/{uuid.uuid4().hex}.png", png_bytes())
        db.add(BusinessDocument(business_id=business_id, doc_type="GSTIN", value_encrypted="sealed", value_key_version=1,
                                value_hash="1" * 64, value_last4="1Z5A", value_unique=True, status=DocStatus.approved,
                                original_filename="gst.pdf", storage_key=doc_key, mime_type="application/pdf",
                                size_bytes=len(PDF_BYTES)))
        await db.execute(update(Business).where(Business.id == business_id).values(logo_key=logo_key))
        await db.commit()

    assert (await client.delete("/me")).status_code == 204
    async with SessionLocal() as db:
        doc = await db.scalar(select(BusinessDocument).where(BusinessDocument.business_id == business_id))
    assert doc is not None and doc.value_unique is False  # kept, but its number is free to register again
    assert await _exists(doc_key)

    first = await _run()
    assert (first.branding_cleared, first.kyb_documents_deleted) == (1, 0)
    assert not await _exists(logo_key) and await _exists(doc_key)
    assert await _run(force=False) is None  # once a day

    async with SessionLocal() as db:
        await db.execute(update(Business).where(Business.id == business_id)
                         .values(deleted_at=utcnow() - timedelta(days=365 * 5 + 1)))
        await db.commit()
    second = await _run()
    assert second.kyb_documents_deleted == 1 and second.kyb_retention_years == 5
    assert not await _exists(doc_key)
    async with SessionLocal() as db:
        assert await db.scalar(select(BusinessDocument.id).where(BusinessDocument.business_id == business_id)) is None

    _, fin = await _new_admin(admin_client, make_client, role="finance", email="fin5@cor1x.test")
    assert (await fin.get("/admin/retention-runs")).status_code == 403
    runs = (await admin_client.get("/admin/retention-runs")).json()["items"]
    assert [r["kybDocumentsDeleted"] for r in runs[:2]] == [1, 0]


async def test_orphans_go_after_a_day_and_only_in_managed_folders(client):
    await signup_and_login(client, "keeper@kaverifoods.in")
    old_orphan = await _store(f"verification/{uuid.uuid4()}/{uuid.uuid4().hex}.pdf", PDF_BYTES, age=timedelta(days=2))
    new_orphan = await _store(f"claim-evidence/{uuid.uuid4()}/{uuid.uuid4().hex}.pdf", PDF_BYTES)
    archive = await _store(f"security-log/2026/{uuid.uuid4().hex}.pdf", PDF_BYTES, age=timedelta(days=400))
    async with SessionLocal() as db:
        business_id = await db.scalar(select(Business.id).limit(1))
        kept = await _store(f"verification/{business_id}/{uuid.uuid4().hex}.pdf", PDF_BYTES, age=timedelta(days=30))
        db.add(BusinessDocument(business_id=business_id, doc_type="IEC", original_filename="iec.pdf", storage_key=kept,
                                mime_type="application/pdf", size_bytes=len(PDF_BYTES), status=DocStatus.pending))
        await db.commit()

    swept = await _run()
    assert swept.orphans_deleted >= 1 and swept.file_errors == 0
    assert not await _exists(old_orphan)
    assert await _exists(new_orphan)  # too new: may be an upload still in flight
    assert await _exists(kept)  # a row points at it
    assert await _exists(archive)  # not a managed folder
