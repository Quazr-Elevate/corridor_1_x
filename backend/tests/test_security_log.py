"""The security log and unusual-activity alerts (ops lane of S10, CX-056,
CX-046, A-085).

Refusals, rate limits and downloads are logged with the route template and
the actor, never an identifier or file name. The log can't be edited or
cleared before 180 days, is archived a day at a time with a manifest, and
the hourly check raises one alert per breach per hour."""
from __future__ import annotations

import importlib.util
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from conftest import PDF_BYTES, sent_emails, signup_and_login
from sqlalchemy import delete, select, update
from sqlalchemy.exc import DBAPIError
from test_admin import ADMIN_EMAIL
from test_admin_accounts import _new_admin

from app.core.config import Settings, settings
from app.core.db import SessionLocal
from app.core.time import utcnow
from app.integrations.storage import get_storage
from app.models import AdminAction, AuthEvent, SecurityAlert, SecurityEvent, User
from app.modules.security_log import alerts, retention


async def _events(kind: str | None = None) -> list[SecurityEvent]:
    async with SessionLocal() as db:
        stmt = select(SecurityEvent).order_by(SecurityEvent.created_at)
        if kind:
            stmt = stmt.where(SecurityEvent.kind == kind)
        return list(await db.scalars(stmt))


async def test_refusals_rate_limits_and_downloads_are_logged(client, admin_client, make_client):
    await signup_and_login(client, "seclog@kaverifoods.in")
    doc = (await client.post("/me/verification-docs", data={"cert_type": "GST Certificate"},
                             files={"file": ("gst-2026.pdf", PDF_BYTES, "application/pdf")})).json()
    assert (await client.get(doc["url"])).status_code == 200
    (dl,) = await _events("download")
    async with SessionLocal() as db:
        (user_id,) = list(await db.scalars(select(User.id)))  # the one trader signed up
    assert (dl.actor_type, dl.actor_id) == ("user", user_id)
    assert dl.route == "/v1/me/verification-docs/{doc_id}/file" and dl.details == {"document": "kyb_document", "id": doc["id"]}
    assert "gst-2026" not in str(dl.details) and dl.request_id

    _, logistics = await _new_admin(admin_client, make_client, role="logistics", email="logi@cor1x.test")
    assert (await logistics.get("/admin/finance-alerts")).status_code == 403
    (denied,) = await _events("access_denied")
    assert denied.actor_type == "admin" and denied.route == "/v1/admin/finance-alerts" and denied.status == 403

    stranger = make_client()
    codes = [(await stranger.post("/admin/login", json={"email": ADMIN_EMAIL, "password": "x"})).status_code for _ in range(11)]
    assert codes[-1] == 429
    limited = await _events("rate_limited")
    assert len(limited) == codes.count(429)
    assert {(e.actor_type, e.actor_id, e.route) for e in limited} == {("anonymous", None, "/v1/admin/login")}
    # 401s (a wrong password) are sign-in events, not this log.
    assert len(await _events()) == 2 + codes.count(429)


async def test_the_log_cant_be_changed_or_cleared_before_180_days(client):
    now = utcnow()
    async with SessionLocal() as db:
        for age in (10, 200, 400):
            db.add(SecurityEvent(kind="access_denied", actor_type="anonymous", method="GET", route="/v1/x",
                                 status=403, created_at=now - timedelta(days=age)))
        await db.commit()
    async with SessionLocal() as db:
        with pytest.raises(DBAPIError):
            await db.execute(update(SecurityEvent).values(status=200))
        await db.rollback()
        with pytest.raises(DBAPIError):
            await db.execute(delete(SecurityEvent))  # the 10-day-old row is protected
        await db.rollback()
        assert await retention.purge(db, now) == {"security_events": 1, "auth_events": 0}  # only the 400-day row
        await db.commit()
    assert sorted((now - e.created_at).days for e in await _events()) == [10, 200]
    with pytest.raises(ValueError, match="at least 180"):
        Settings(security_log_retention_days=90)


async def test_each_day_is_archived_once_with_a_manifest(client):
    day = (utcnow() - timedelta(days=1)).date()
    at = utcnow() - timedelta(days=1)
    async with SessionLocal() as db:
        db.add(SecurityEvent(kind="download", actor_type="anonymous", method="GET", route="/v1/x", status=200,
                             created_at=at))
        db.add(AuthEvent(subject_type="user", event="login_failed", created_at=at))
        await db.commit()
        archived = await retention.archive_day(db, day)
        assert archived.written and archived.counts == {"security_events": 1, "auth_events": 1, "admin_actions": 0}
        assert not (await retention.archive_day(db, day)).written  # once
    assert await retention.verify_day(day)
    prefix = f"{settings.security_log_archive_prefix}/{day:%Y}/{day:%m}/{day:%d}"
    await get_storage().save(b"edited", f"{prefix}/auth_events.jsonl.gz", "application/gzip")
    assert not await retention.verify_day(day)  # a changed file shows


async def test_breaches_raise_one_alert_an_hour_for_the_super_admin(admin_client, make_client, monkeypatch):
    for name, value in (("alert_failed_logins_per_hour", 3), ("alert_failed_logins_per_account_hour", 3),
                        ("alert_refusals_per_actor_hour", 2), ("alert_reveals_per_admin_hour", 2)):
        monkeypatch.setattr(settings, name, value)
    stranger = make_client()
    for _ in range(3):
        await stranger.post("/admin/login", json={"email": ADMIN_EMAIL, "password": "wrong-password"})
    logistics_id, logistics = await _new_admin(admin_client, make_client, role="logistics", email="logi@cor1x.test")
    for _ in range(2):
        await logistics.get("/admin/finance-alerts")
    async with SessionLocal() as db:
        for _ in range(2):
            db.add(AdminAction(admin_email="mgr@cor1x.test", admin_user_id=None, action="bank_account.revealed",
                               target_type="bank_account", target_id=str(uuid.uuid4())))
        await db.commit()
        raised = await alerts.check(db)
        await db.commit()
        assert sorted(a.check_name for a in raised) == ["failed_logins", "failed_logins_account", "refusals", "reveals"]
        assert await alerts.check(db) == []  # once an hour

    # Only someone with security.view sees them.
    assert (await logistics.get("/admin/security-alerts")).status_code == 403
    items = (await admin_client.get("/admin/security-alerts")).json()["items"]
    refusal = next(a for a in items if a["checkName"] == "refusals")
    assert refusal["subject"] == f"admin:{logistics_id}" and refusal["count"] == 2 and "logi@" not in refusal["message"]
    assert (await admin_client.post(f"/admin/security-alerts/{refusal['id']}/acknowledge")).status_code == 200
    assert (await admin_client.post(f"/admin/security-alerts/{refusal['id']}/acknowledge")).status_code == 409
    assert len((await admin_client.get("/admin/security-alerts")).json()["items"]) == 3


async def test_the_hourly_job_emails_new_alerts(admin_client, make_client, monkeypatch):
    monkeypatch.setattr(settings, "alert_failed_logins_per_hour", 2)
    monkeypatch.setattr(settings, "security_alert_email", "ops@cor1x.test")
    stranger = make_client()
    for _ in range(2):
        await stranger.post("/admin/login", json={"email": "nobody@cor1x.test", "password": "wrong-password"})
    path = Path(__file__).resolve().parent.parent / "scripts" / "expire_rfqs.py"
    spec = importlib.util.spec_from_file_location("expire_rfqs", path)
    job = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(job)
    await job.main()
    (mail,) = sent_emails("ops@cor1x.test")
    assert "2 failed sign-ins" in mail.text
    async with SessionLocal() as db:
        (alert,) = list(await db.scalars(select(SecurityAlert)))
    assert alert.emailed
