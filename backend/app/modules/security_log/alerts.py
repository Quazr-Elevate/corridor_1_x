"""Unusual-activity alerts (CX-046, A-085).

The hourly job counts the last hour against thresholds (settings, to tune
once real traffic is seen): failed sign-ins overall and per account,
refusals and downloads per actor, sensitive reveals per admin. Each breach
is one ``security_alerts`` row per check, subject and hour, and is emailed
to ``SECURITY_ALERT_EMAIL`` when one is set. Alerts only tell people;
rate limits and lockouts do the blocking."""
from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import Conflict, NotFound
from app.core.time import utcnow
from app.models.admin_action import AdminAction
from app.models.auth_session import AuthEvent
from app.models.security import SecurityAlert, SecurityEvent

log = logging.getLogger(__name__)

WINDOW = timedelta(hours=1)
#: Admin actions that show someone a sensitive value or file.
REVEAL_ACTIONS = ("kyb.value_viewed", "kyb.file_viewed", "bank_account.revealed", "identity.unmasked",
                  "listing.certificate_viewed")


@dataclass(frozen=True)
class Breach:
    check: str
    subject: str
    count: int
    threshold: int
    message: str


def _subject(actor_type: str, actor_id) -> str:
    return "anonymous" if actor_type == "anonymous" else f"{actor_type}:{actor_id}"


async def _breaches(db: AsyncSession, since: datetime) -> list[Breach]:
    out: list[Breach] = []
    t = settings.alert_failed_logins_per_hour
    failed = await db.scalar(select(func.count()).select_from(AuthEvent).where(
        AuthEvent.event == "login_failed", AuthEvent.created_at >= since))
    if failed >= t:
        out.append(Breach("failed_logins", "all", failed, t, f"{failed} failed sign-ins in the last hour (alert at {t})."))

    t = settings.alert_failed_logins_per_account_hour
    for kind, sid, n in await db.execute(
        select(AuthEvent.subject_type, AuthEvent.subject_id, func.count())
        .where(AuthEvent.event == "login_failed", AuthEvent.created_at >= since, AuthEvent.subject_id.is_not(None))
        .group_by(AuthEvent.subject_type, AuthEvent.subject_id).having(func.count() >= t)
    ):
        out.append(Breach("failed_logins_account", f"{kind}:{sid}", n, t,
                          f"{n} failed sign-ins for {kind} {sid} in the last hour (alert at {t})."))

    for check, kind, t, what in (
        ("refusals", "access_denied", settings.alert_refusals_per_actor_hour, "refused requests"),
        ("downloads", "download", settings.alert_downloads_per_actor_hour, "document downloads"),
    ):
        for actor_type, actor_id, n in await db.execute(
            select(SecurityEvent.actor_type, SecurityEvent.actor_id, func.count())
            .where(SecurityEvent.kind == kind, SecurityEvent.created_at >= since)
            .group_by(SecurityEvent.actor_type, SecurityEvent.actor_id).having(func.count() >= t)
        ):
            subject = _subject(actor_type, actor_id)
            out.append(Breach(check, subject, n, t, f"{n} {what} by {subject} in the last hour (alert at {t})."))

    t = settings.alert_reveals_per_admin_hour
    for admin_id, email, n in await db.execute(
        select(AdminAction.admin_user_id, AdminAction.admin_email, func.count())
        .where(AdminAction.action.in_(REVEAL_ACTIONS), AdminAction.created_at >= since)
        .group_by(AdminAction.admin_user_id, AdminAction.admin_email).having(func.count() >= t)
    ):
        out.append(Breach("reveals", f"admin:{admin_id}", n, t,
                          f"{n} sensitive values or files opened by {email} in the last hour (alert at {t})."))
    return out


async def check(db: AsyncSession, now: datetime | None = None) -> list[SecurityAlert]:
    """New alerts for the last hour; one already raised this hour isn't repeated. The caller commits."""
    now = now or utcnow()
    window_start = now.replace(minute=0, second=0, microsecond=0)
    raised = []
    for b in await _breaches(db, now - WINDOW):
        exists = await db.scalar(select(SecurityAlert.id).where(
            SecurityAlert.check_name == b.check, SecurityAlert.subject == b.subject,
            SecurityAlert.window_start == window_start,
        ))
        if exists:
            continue
        alert = SecurityAlert(id=uuid.uuid4(), check_name=b.check, subject=b.subject[:60], window_start=window_start,
                              count=b.count, threshold=b.threshold, message=b.message[:300], emailed=False)
        db.add(alert)
        raised.append(alert)
        log.warning("security_alert check=%s subject=%s count=%s threshold=%s", b.check, b.subject, b.count, b.threshold)
    await db.flush()
    return raised


async def open_alerts(db: AsyncSession) -> list[SecurityAlert]:
    return list(await db.scalars(
        select(SecurityAlert).where(SecurityAlert.acknowledged_at.is_(None)).order_by(SecurityAlert.created_at.desc())
    ))


async def acknowledge(db: AsyncSession, admin_id: uuid.UUID, alert_id: uuid.UUID | None) -> SecurityAlert:
    alert = await db.get(SecurityAlert, alert_id) if alert_id else None
    if alert is None:
        raise NotFound("Alert not found.")
    if alert.acknowledged_at is not None:
        raise Conflict("This alert has already been acknowledged.")
    alert.acknowledged_at, alert.acknowledged_by = utcnow(), admin_id
    return alert
