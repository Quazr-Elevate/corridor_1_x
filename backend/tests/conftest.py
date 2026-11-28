"""Test harness: the real ASGI app against a throwaway SQLite DB.

Environment is set BEFORE importing ``app`` so Settings/engine pick it up
(env vars override backend/.env).
"""
from __future__ import annotations

import base64
import os
import re
import shutil
import struct
import sys
import tempfile
import zlib
from pathlib import Path

import bcrypt
import pytest
import pytest_asyncio

# Cheap bcrypt in tests (production uses the library default cost).
_orig_gensalt = bcrypt.gensalt
bcrypt.gensalt = lambda rounds=4, prefix=b"2b": _orig_gensalt(4, prefix)  # type: ignore[assignment]

_TMP = Path(tempfile.mkdtemp(prefix="cor1x-tests-"))
ADMIN_EMAIL = "admin@cor1x.test"
ADMIN_PASSWORD = "admin-pass-123"

os.environ.update(
    {
        # TEST_DATABASE_URL runs the suite on another database (Postgres)
        # without touching the one in DATABASE_URL.
        "DATABASE_URL": os.environ.get("TEST_DATABASE_URL") or f"sqlite+aiosqlite:///{_TMP / 'test.db'}",
        "DEBUG": "false",
        "TEST_HARNESS": "true",
        "CROSS_SITE_COOKIES": "false",
        "SESSION_SECRET": "test-session-secret-0123456789abcdef",
        # Tests talk plain http to http://testserver, so no Secure cookies.
        "COOKIE_SECURE": "false",
        # Two encryption key versions (2 = current) to exercise rotation.
        "KYB_ENC_KEYS": "1:" + base64.b64encode(b"k" * 32).decode() + ",2:" + base64.b64encode(b"K" * 32).decode(),
        "KYB_HASH_KEY": base64.b64encode(b"h" * 32).decode(),
        "ADMIN_EMAIL": ADMIN_EMAIL,
        "ADMIN_PASSWORD_HASH": bcrypt.hashpw(ADMIN_PASSWORD.encode(), bcrypt.gensalt(rounds=4)).decode(),
        "EMAIL_PROVIDER": "console",
        "EMAIL_OUTBOX_DIR": str(_TMP / "outbox"),
        "SMS_PROVIDER": "console",
        "SMS_OUTBOX_DIR": str(_TMP / "outbox" / "sms"),
        "STORAGE_BACKEND": "local",
        "STORAGE_DIR": str(_TMP / "uploads"),
        "LOOKUPS_STUB": "false",
        # No network in tests: fixed rates, no background refresh.
        "FX_ENABLED": "false",
        "FX_PROVIDERS": "static",
        "FX_SUPPORTED_CURRENCIES": "INR,AED,USD",
        "RATE_LIMIT_ENABLED": "true",
        "RATE_LIMIT_TRUSTED_PROXIES": "0",
        "LOG_LEVEL": "WARNING",
        "CORS_ORIGINS": "http://localhost:3000",
        "FRONTEND_BASE_URL": "http://localhost:3000",
    }
)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx  # noqa: E402
from sqlalchemy import delete, select, text, update  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.db import SessionLocal, engine  # noqa: E402
from app.integrations.email import get_provider  # noqa: E402
from app.main import app as asgi_app  # noqa: E402
from app.models.base import Base  # noqa: E402
from app.models.business import Business, BusinessStatus  # noqa: E402
from app.models.ledger import ledger_guard_sql  # noqa: E402
from app.models.security import security_log_guard_sql  # noqa: E402
from app.models.user import User  # noqa: E402
from app.models.user_identity import UserIdentity  # noqa: E402
from app.modules.lookups.router import clear_cache as clear_lookup_cache  # noqa: E402
from app.modules.masking import service as masking  # noqa: E402
from app.ratelimit import get_limiter  # noqa: E402


def pytest_collection_modifyitems(items):
    # One event loop for the whole session (the engine's pool is global).
    marker = pytest.mark.asyncio(loop_scope="session")
    for item in items:
        if pytest_asyncio.is_async_test(item):
            item.add_marker(marker, append=False)


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(_TMP, ignore_errors=True)


async def _seed(conn) -> None:
    """Default countries, KYB document types and listing templates (what
    migrations 0021, 0023, 0026, 0028 and 0029 seed)."""
    from app.models.country import Country
    from app.models.kyb_document_type import KybDocumentType
    from app.modules.verification.seed import default_country_rows, default_rows

    from app.models.country import CountryDocumentRule
    from app.modules.verification.seed import default_country_links, default_rule_rows

    types = default_rows()
    await conn.execute(Country.__table__.insert(), default_country_rows())
    await conn.execute(KybDocumentType.__table__.insert(), types)
    if rules := default_rule_rows(types):
        await conn.execute(CountryDocumentRule.__table__.insert(), rules)
    for code, links in default_country_links(types).items():
        await conn.execute(Country.__table__.update().where(Country.code == code).values(**links))
    from app.models.listing import CategoryCertificateRequirement, CertificateType, SpecParameter
    from app.modules.catalog.seed import default_certificate_rows, default_requirement_rows, default_spec_rows

    certificates = default_certificate_rows()
    await conn.execute(SpecParameter.__table__.insert(), default_spec_rows())
    await conn.execute(CertificateType.__table__.insert(), certificates)
    await conn.execute(CategoryCertificateRequirement.__table__.insert(), default_requirement_rows(certificates))
    from app.models.credits import CreditPlan, CreditPrice
    from app.modules.credits.seed import default_plan_rows, default_price_rows

    await conn.execute(CreditPrice.__table__.insert(), default_price_rows())
    await conn.execute(CreditPlan.__table__.insert(), default_plan_rows())
    from app.models.rfq import TradeSetting
    from app.modules.rfq.seed import default_setting_rows

    await conn.execute(TradeSetting.__table__.insert(), default_setting_rows())


@pytest_asyncio.fixture(scope="session", loop_scope="session", autouse=True)
async def _schema():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _seed(conn)
    yield
    await engine.dispose()


@pytest_asyncio.fixture(loop_scope="session", autouse=True)
async def _clean():
    yield
    async with engine.begin() as conn:
        # The trade ledger and the security log refuse deletes; wiping them
        # between tests lifts those guards for this one transaction.
        if conn.dialect.name == "postgresql":
            await conn.execute(text("SET LOCAL session_replication_role = replica"))
        else:
            for t in ("ledger_transactions", "ledger_entries"):
                for o in ("update", "delete"):
                    await conn.execute(text(f"DROP TRIGGER IF EXISTS trg_{t}_insert_only_{o}"))
            for name in ("trg_security_events_no_update", "trg_security_events_keep_floor"):
                await conn.execute(text(f"DROP TRIGGER IF EXISTS {name}"))
        # A reversal points at the posting it reverses: those rows go first.
        await conn.execute(text("DELETE FROM ledger_entries"))
        await conn.execute(text("DELETE FROM ledger_transactions WHERE reverses_id IS NOT NULL"))
        for table in reversed(Base.metadata.sorted_tables):
            await conn.execute(delete(table))
        if conn.dialect.name != "postgresql":
            for sql in [*ledger_guard_sql("sqlite"), *security_log_guard_sql("sqlite")]:
                await conn.execute(text(sql))
        await _seed(conn)
    await get_limiter().reset()
    get_provider().sent.clear()
    clear_lookup_cache()


#: Every API route lives under /v1; paths in tests are relative to it. Use
#: ``ROOT_URL + "/health"`` for the few routes outside the version prefix.
ROOT_URL = "http://testserver"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=asgi_app), base_url=ROOT_URL + "/v1")


@pytest_asyncio.fixture(loop_scope="session")
async def client():
    async with _client() as c:
        yield c


@pytest_asyncio.fixture(loop_scope="session")
async def make_client():
    clients: list[httpx.AsyncClient] = []

    def _make() -> httpx.AsyncClient:
        c = _client()
        clients.append(c)
        return c

    yield _make
    for c in clients:
        await c.aclose()


@pytest_asyncio.fixture(loop_scope="session")
async def admin_client(make_client):
    c = make_client()
    r = await c.post("/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return c


# ── helpers ──────────────────────────────────────────────────────────


def user_with_email(email: str):
    """Clause: the account signed in with ``email`` (it lives in the vault,
    ``user_identities``, since CX-149)."""
    return User.id == select(UserIdentity.user_id).where(UserIdentity.email == email).scalar_subquery()


def sent_emails(to: str | None = None):
    msgs = list(get_provider().sent)
    return [m for m in msgs if to is None or m.to == to]


def code_from_email(to: str) -> str:
    msg = [m for m in sent_emails(to) if "verification code" in m.subject][-1]
    match = re.search(r"\b(\d{6})\b", msg.text)
    assert match, msg.text
    return match.group(1)


async def signup_and_login(
    c: httpx.AsyncClient,
    email: str,
    *,
    password: str = "Sup3r-secret!",
    full_name: str = "Asha Rao",
    company_name: str | None = None,
    country: str = "IN",
    position: str | None = None,
) -> dict:
    """Code → verify → complete; the client ends up signed in."""
    r = await c.post("/auth/signup/code", json={"email": email})
    assert r.status_code == 200, r.text
    r = await c.post("/auth/signup/verify", json={"email": email, "code": code_from_email(email.lower())})
    assert r.status_code == 200, r.text
    body = {
        "email": email,
        "fullName": full_name,
        "companyName": company_name or f"{email.split('@')[0]} {email.split('@')[1].split('.')[0]} Trading",
        "country": country,
        "password": password,
        "acceptTerms": True,
    }
    if position:
        body["position"] = position
    r = await c.post("/auth/signup/complete", json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def fill_mandatory(c: httpx.AsyncClient, *, n: int = 1) -> None:
    """Everything KYB submission needs (India): company name + address +
    GSTIN + PAN entries, plus the older Passport sections."""
    r = await c.post(
        "/onboarding/company",
        json={
            "legalName": f"Acme Agro {n} Pvt Ltd",
            "industry": "Rice",
            "operatingCountries": ["IN"],
            "addressLine": f"{n} Market Road, Karnal 132001",
            "country": "IN",
        },
    )
    assert r.status_code == 200, r.text
    r = await c.post(
        "/onboarding/contact",
        json={"fullName": "Asha Rao", "phone": f"+91 98765 0000{n}", "position": "Director"},
    )
    assert r.status_code == 200, r.text
    r = await c.post("/onboarding/business", json={"tradePosition": "both"})
    assert r.status_code == 200, r.text
    types = {t["code"]: t["id"] for t in (await c.get("/kyb/document-types")).json()["items"]}
    for code, value in (("gstin", f"{n:02d}AAAAA{n:04d}A1Z5"), ("pan", f"AAAAA{n:04d}A")):
        r = await c.post("/me/verification-docs", data={"documentTypeId": types[code], "value": value})
        assert r.status_code == 201, r.text


async def upload_photo(c: httpx.AsyncClient) -> str:
    r = await c.post("/products/upload-photo", files={"file": ("p.png", png_bytes(), "image/png")})
    assert r.status_code == 201, r.text
    return r.json()["url"]


async def complete_listing(c: httpx.AsyncClient, **over) -> dict:
    """Create a draft that meets the submit checklist (decision A-023): the
    plan's minimum fields, one photo and the category's required specs."""
    from datetime import timedelta

    from app.core.time import utcnow

    category = over.get("category", "Rice")
    template = (await c.get("/public/catalog/template", params={"category": category})).json()
    body = {
        "name": "1121 Steam Basmati",
        "category": category,
        "description": "Aromatic long grain",
        "grade": "Grade A",
        "originCountry": "IN",
        "originState": "Haryana",
        "quantity": "500",
        "moq": "25",
        "capacityPerMonth": "2000",
        "capacityUnit": "MT",
        "leadTimeDays": 14,
        "priceMin": "72.50",
        "priceMax": "80.00",
        "priceValidUntil": (utcnow().date() + timedelta(days=30)).isoformat(),
        "incoterms": ["FOB", "CIF"],
        "photos": [await upload_photo(c)],
        "specs": [{"parameterId": p["id"], "value": "5"} for p in template["specParameters"] if p["isRequired"]],
    }
    body.update(over)
    r = await c.post("/products", json=body)
    assert r.status_code == 201, r.text
    product = r.json()
    # The documents the category requires (A-049), so the listing can be submitted.
    template = (await c.get("/public/catalog/template", params={"category": body["category"]})).json()
    required = [t["id"] for t in template["certificateTypes"] if t["isRequired"]]
    for type_id in required:
        r = await c.post(
            f"/products/{product['id']}/certificates",
            data={"certificateTypeId": type_id},
            files={"file": ("document.pdf", PDF_BYTES, "application/pdf")},
        )
        assert r.status_code == 201, r.text
    if required:
        product = (await c.get(f"/products/{product['id']}")).json()
    return product


async def publish_listing(c: httpx.AsyncClient, admin: httpx.AsyncClient, product_id: str) -> None:
    """Seller submits, reviewer approves: the listing is in the market if the
    business is verified."""
    r = await c.post(f"/products/{product_id}/submit")
    assert r.status_code == 200, r.text
    r = await admin.post(f"/admin/listings/{product_id}/approve")
    assert r.status_code == 200, r.text


async def force_published(*product_ids: str) -> None:
    """Mark listings published without the review steps, for tests about
    something else (prices, reveals)."""
    import uuid

    from app.core.time import utcnow
    from app.models.product import Product

    async with SessionLocal() as db:
        await db.execute(
            update(Product)
            .where(Product.id.in_([uuid.UUID(p) for p in product_ids]))
            .values(status="published", published_at=utcnow())
        )
        await db.commit()


async def set_status(user_id: str, status: BusinessStatus) -> None:
    """Force the user's business into ``status`` (consistent with the CHECKs)."""
    import uuid

    from app.core.time import utcnow

    async with SessionLocal() as db:
        user = await db.get(User, uuid.UUID(user_id))
        now = utcnow()
        values = {"verification_status": status}
        if status != BusinessStatus.draft:
            values["verification_submitted_at"] = now
        if status == BusinessStatus.verified:
            values["verified_at"] = now
            business = await db.get(Business, user.business_id)
            values["company_code"] = business.company_code or masking.new_code(business.country)
        if status == BusinessStatus.rejected:
            values["verification_rejected_reason"] = "test"
        await db.execute(update(Business).where(Business.id == user.business_id).values(**values))
        await db.commit()


def png_bytes(size: int = 4) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = zlib.compress((b"\x00" + b"\x10\x80\x20" * size) * size)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


def _clean_pdf() -> bytes:
    """A one-page PDF as uploads store it: already rewritten without metadata,
    so a stored copy is byte-for-byte this value."""
    from io import BytesIO

    from pypdf import PdfWriter

    from app.shared.images import _rebuild_pdf

    writer = PdfWriter()
    writer.add_blank_page(72, 72)
    writer.metadata = None
    out = BytesIO()
    writer.write(out)
    return _rebuild_pdf(out.getvalue())


PDF_BYTES = _clean_pdf()


async def verify_business(admin: httpx.AsyncClient, user_id: str) -> httpx.Response:
    """Approve a business the way a reviewer must (A-054): open each pending
    document (its file, or its number when there is no file), approve it,
    then verify the company."""
    reason = {"reason": "KYB review of this business"}
    detail = await admin.post(f"/admin/users/{user_id}/open", json=reason)
    for doc_id in detail.json().get("unopenedDocIds", []) if detail.status_code == 200 else []:
        if (await admin.post(f"/admin/docs/{doc_id}/file", json=reason)).status_code != 200:
            await admin.post(f"/admin/docs/{doc_id}/reveal", json=reason)
        await admin.post(f"/admin/docs/{doc_id}/approve")
    return await admin.post(f"/admin/users/{user_id}/verify")
