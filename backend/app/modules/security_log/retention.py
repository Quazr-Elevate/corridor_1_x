"""Keeping the security log for as long as CERT-In asks, and no longer
(CX-056, A-085).

``security_events`` and ``auth_events`` are purged after
``SECURITY_LOG_RETENTION_DAYS`` (never under 180; the database refuses
younger deletes anyway). ``admin_actions`` is not purged: it is also the
record of who approved money and identity decisions. Each day is archived
to the storage bucket as gzipped JSON lines with a SHA-256 manifest, so a
lost database doesn't lose the log and a changed file can be detected."""
from __future__ import annotations

import gzip
import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.time import utcnow
from app.integrations.storage import get_storage
from app.models.admin_action import AdminAction
from app.models.auth_session import AuthEvent
from app.models.security import RETENTION_FLOOR_DAYS, SecurityEvent

log = logging.getLogger(__name__)

ARCHIVED = (SecurityEvent, AuthEvent, AdminAction)
PURGED = (SecurityEvent, AuthEvent)


@dataclass(frozen=True)
class Archive:
    day: date
    counts: dict[str, int]
    written: bool


def _cutoff(now: datetime) -> datetime:
    return now - timedelta(days=max(settings.security_log_retention_days, RETENTION_FLOOR_DAYS))


async def purge(db: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """Delete what is older than the retention period. The caller commits."""
    cutoff = _cutoff(now or utcnow())
    removed = {}
    for model in PURGED:
        result = await db.execute(delete(model).where(model.created_at < cutoff))
        removed[model.__tablename__] = result.rowcount or 0
    return removed


def _row(obj) -> dict:
    return {c.name: getattr(obj, c.key) for c in obj.__table__.columns}


def _jsonl_gz(rows: list[dict]) -> bytes:
    body = "".join(json.dumps(r, default=str, ensure_ascii=False, sort_keys=True) + "\n" for r in rows)
    return gzip.compress(body.encode(), mtime=0)


def _prefix(day: date) -> str:
    return f"{settings.security_log_archive_prefix}/{day:%Y}/{day:%m}/{day:%d}"


async def archive_day(db: AsyncSession, day: date, *, overwrite: bool = False) -> Archive:
    """One UTC day of all three tables. A day already archived is left alone,
    so the hourly job can call this every time."""
    storage, prefix = get_storage(), _prefix(day)
    if not overwrite and await storage.exists(f"{prefix}/manifest.json"):
        return Archive(day, {}, False)
    start = datetime.combine(day, time.min, tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    files, counts = {}, {}
    for model in ARCHIVED:
        rows = [_row(r) for r in await db.scalars(
            select(model).where(model.created_at >= start, model.created_at < end).order_by(model.created_at)
        )]
        data = _jsonl_gz(rows)
        name = f"{model.__tablename__}.jsonl.gz"
        await storage.save(data, f"{prefix}/{name}", "application/gzip")
        files[name] = {"rows": len(rows), "sha256": hashlib.sha256(data).hexdigest()}
        counts[model.__tablename__] = len(rows)
    manifest = {"day": day.isoformat(), "created_at": utcnow().isoformat(), "files": files}
    # The manifest goes last: its presence means the day is complete.
    await storage.save(json.dumps(manifest, indent=2).encode(), f"{prefix}/manifest.json", "application/json")
    log.info("security_log_archived day=%s rows=%s", day, sum(counts.values()))
    return Archive(day, counts, True)


async def verify_day(day: date) -> bool:
    """The day's files still match their manifest."""
    storage, prefix = get_storage(), _prefix(day)
    manifest = json.loads(await storage.open(f"{prefix}/manifest.json"))
    for name, meta in manifest["files"].items():
        if hashlib.sha256(await storage.open(f"{prefix}/{name}")).hexdigest() != meta["sha256"]:
            return False
    return True
