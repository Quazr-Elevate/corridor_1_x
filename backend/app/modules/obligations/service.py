"""The compliance calendar (M6 · S14, CX-128, A-088).

Every recurring duty has a due date and an owning role. The hourly sweep
keeps the generated ones in step with their sources: each running
merchanting clock's deadline (finance), each approved KYB document with an
expiry date (reviewer), and a yearly sanctions re-screen of each verified
company (reviewer). Staff add the rest (licence renewals, bank reports).
An obligation is due once it is within ``ALERT_DAYS``; the Tower dashboard
shows what is due and what is overdue. Marking a recurring one done adds
the next."""
from __future__ import annotations

import calendar
import uuid
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequest, Conflict, NotFound
from app.core.time import ensure_aware, utcnow
from app.models.business import Business, BusinessStatus
from app.models.business_document import BusinessDocument, DocStatus
from app.models.compliance import GENERATED_KINDS, Obligation
from app.models.deal import Deal
from app.models.escrow import MerchantingClock

ALERT_DAYS = 7
CLOCK_LABELS = {"completion": "completion deadline", "outlay": "outlay recovery deadline"}


@dataclass(frozen=True)
class Swept:
    added: int
    cancelled: int
    newly_due: int


def next_due(due: date, recurrence: str) -> date:
    """The next date after ``due``; a month end stays inside the month (31 Jan → 28 Feb)."""
    months = {"monthly": 1, "quarterly": 3, "yearly": 12}[recurrence]
    m = due.month - 1 + months
    year, month = due.year + m // 12, m % 12 + 1
    return date(year, month, min(due.day, calendar.monthrange(year, month)[1]))


async def _ensure(db: AsyncSession, *, kind: str, subject: str, source: tuple[str, str], due_on: date,
                  owner_role: str, recurrence: str = "none") -> bool:
    """Add the obligation unless one already exists for this source and date;
    an open one for the same source at another date is cancelled (the date moved)."""
    rows = list(await db.scalars(select(Obligation).where(
        Obligation.source_type == source[0], Obligation.source_id == source[1])))
    if any(o.due_on == due_on for o in rows):
        return False
    if recurrence == "none":
        for o in rows:
            if o.status == "open":
                o.status, o.note = "cancelled", "The date changed."
    db.add(Obligation(id=uuid.uuid4(), kind=kind, subject=subject[:200], source_type=source[0], source_id=source[1],
                      due_on=due_on, owner_role=owner_role, recurrence=recurrence, status="open", created_at=utcnow()))
    return True


async def _cancel_open(db: AsyncSession, source: tuple[str, str], note: str) -> int:
    n = 0
    for o in await db.scalars(select(Obligation).where(
            Obligation.source_type == source[0], Obligation.source_id == source[1], Obligation.status == "open")):
        o.status, o.note = "cancelled", note
        n += 1
    return n


async def sweep(db: AsyncSession, today: date | None = None) -> Swept:
    today = today or utcnow().date()
    added = cancelled = 0
    for clock, code in (await db.execute(select(MerchantingClock, Deal.code).join(Deal, Deal.id == MerchantingClock.deal_id))).all():
        source = ("merchanting_clock", str(clock.id))
        if clock.completed_at is not None:
            cancelled += await _cancel_open(db, source, "The clock completed.")
            continue
        added += await _ensure(db, kind="merchanting_clock", subject=f"{code}: {CLOCK_LABELS[clock.kind]}", source=source,
                               due_on=ensure_aware(clock.deadline_at).date(), owner_role="finance")
    docs = await db.execute(select(BusinessDocument, Business.company_code)
                            .join(Business, Business.id == BusinessDocument.business_id)
                            .where(BusinessDocument.expires_on.is_not(None)))
    for doc, code in docs.all():
        source = ("business_document", str(doc.id))
        if doc.status != DocStatus.approved:
            cancelled += await _cancel_open(db, source, "The document is no longer approved.")
            continue
        added += await _ensure(db, kind="document_expiry", subject=f"{code or 'Company'}: {doc.doc_type} expires",
                               source=source, due_on=doc.expires_on, owner_role="reviewer")
    verified = await db.execute(select(Business.id, Business.company_code, Business.verified_at).where(
        Business.verification_status == BusinessStatus.verified, Business.deleted_at.is_(None)))
    for business_id, code, verified_at in verified.all():
        source = ("business_rescreen", str(business_id))
        if await db.scalar(select(Obligation.id).where(Obligation.source_type == source[0],
                                                       Obligation.source_id == source[1]).limit(1)):
            continue  # the yearly chain carries on from the last one done
        added += await _ensure(db, kind="sanctions_rescreen", subject=f"{code or 'Company'}: yearly sanctions re-screen",
                               source=source, due_on=next_due(ensure_aware(verified_at).date(), "yearly"),
                               owner_role="reviewer", recurrence="yearly")
    newly_due = 0
    for o in await db.scalars(select(Obligation).where(
            Obligation.status == "open", Obligation.alerted_at.is_(None),
            Obligation.due_on <= today + timedelta(days=ALERT_DAYS))):
        o.alerted_at = utcnow()
        newly_due += 1
    await db.flush()
    return Swept(added, cancelled, newly_due)


async def listing(db: AsyncSession, scope: str, today: date | None = None) -> list[Obligation]:
    """``due``: open and due within the alert window or overdue; ``open``: every open one; ``done``: the last 100 done."""
    today = today or utcnow().date()
    q = select(Obligation)
    if scope == "due":
        q = q.where(Obligation.status == "open", Obligation.due_on <= today + timedelta(days=ALERT_DAYS))
    elif scope == "open":
        q = q.where(Obligation.status == "open")
    else:
        q = q.where(Obligation.status == "done").order_by(Obligation.done_at.desc()).limit(100)
        return list(await db.scalars(q))
    return list(await db.scalars(q.order_by(Obligation.due_on, Obligation.created_at)))


async def add(db: AsyncSession, admin_id: uuid.UUID, *, kind: str, subject: str, due_on: date, owner_role: str,
              recurrence: str) -> Obligation:
    """A duty staff track by hand: a licence renewal, a bank report."""
    if kind in GENERATED_KINDS:
        raise BadRequest("That kind is added by the calendar itself.")
    item = Obligation(id=uuid.uuid4(), kind=kind, subject=subject, due_on=due_on, owner_role=owner_role,
                      recurrence=recurrence, status="open", created_by=admin_id, created_at=utcnow())
    db.add(item)
    await db.flush()
    return item


async def _open(db: AsyncSession, obligation_id: uuid.UUID | None) -> Obligation:
    item = await db.get(Obligation, obligation_id, with_for_update=True) if obligation_id else None
    if item is None:
        raise NotFound("Obligation not found.")
    if item.status != "open":
        raise Conflict("This obligation is already closed.")
    return item


async def complete(db: AsyncSession, admin_id: uuid.UUID, obligation_id: uuid.UUID | None,
                   note: str) -> tuple[Obligation, Obligation | None]:
    """Mark it done, saying how; a recurring one gets its next date."""
    item = await _open(db, obligation_id)
    item.status, item.done_at, item.done_by, item.note = "done", utcnow(), admin_id, note
    following = None
    if item.recurrence != "none":
        following = Obligation(
            id=uuid.uuid4(), kind=item.kind, subject=item.subject, source_type=item.source_type,
            source_id=item.source_id, due_on=next_due(item.due_on, item.recurrence), owner_role=item.owner_role,
            recurrence=item.recurrence, status="open", created_by=admin_id, created_at=utcnow(),
        )
        db.add(following)
    await db.flush()
    return item, following


async def cancel(db: AsyncSession, obligation_id: uuid.UUID | None, note: str) -> Obligation:
    item = await _open(db, obligation_id)
    if item.kind in GENERATED_KINDS:
        raise Conflict("The calendar keeps this one in step with its source; it closes when the source does.")
    item.status, item.note = "cancelled", note
    return item


async def set_document_expiry(db: AsyncSession, doc_id: uuid.UUID | None, expires_on: date | None) -> BusinessDocument:
    doc = await db.get(BusinessDocument, doc_id) if doc_id else None
    if doc is None:
        raise NotFound("Document not found.")
    if expires_on is not None and expires_on <= utcnow().date():
        raise BadRequest("The expiry date must be in the future.")
    doc.expires_on = expires_on
    if expires_on is None:
        await _cancel_open(db, ("business_document", str(doc.id)), "The expiry date was removed.")
    return doc
