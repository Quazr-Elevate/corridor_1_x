"""Close RFQs whose open period ran out without an offer, mark offers past
their date expired, remind buyers of offers that end tomorrow, write off
plan credits whose plan has ended, and delete sign-up and reset codes older
than 24 hours, lapse LOIs and contracts not signed in time, and run the
merchanting clocks, and keep the security log: alert on unusual activity,
purge past retention, archive yesterday, record missed force-majeure
notices, accept deals whose claim window ended, close settled deals, watch
for pairs gone quiet and keep the compliance calendar, and once a day clear
files past their retention (cron, hourly: CX-178, CX-183, CX-173, CX-149,
CX-104, CX-114, CX-046, CX-056, CX-115, CX-122, CX-126, CX-127, CX-128,
CX-057, CX-015).

This job owns RFQ cancellation and refunds. Lists show overdue requests as
expired immediately, but never commit changes. Monitor the job for missed runs.

    python scripts/expire_rfqs.py
"""
from __future__ import annotations

import asyncio
from datetime import timedelta
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import notifications  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.core.db import SessionLocal  # noqa: E402
from app.core.time import utcnow  # noqa: E402
from app.main import configure_integrations  # noqa: E402
from app.modules.accounts.service import owner_contact  # noqa: E402
from app.modules.auth.service import purge_old_codes  # noqa: E402
from app.modules.contracts.documents import lapse_due  # noqa: E402
from app.modules.circumvention.service import sweep as watch_pairs  # noqa: E402
from app.modules.credits.service import expire_due_plans  # noqa: E402
from app.modules.escrow.clocks import sweep as sweep_clocks  # noqa: E402
from app.modules.execution.acceptance import accept_expired, close_due  # noqa: E402
from app.modules.execution.production import record_missed_notices  # noqa: E402
from app.modules.obligations.service import sweep as sweep_calendar  # noqa: E402
from app.modules.security_log import alerts as security_alerts  # noqa: E402
from app.modules.security_log import retention  # noqa: E402
from app.modules.quotes.service import expire_offers_due, offers_to_remind  # noqa: E402
from app.modules.retention import service as data_retention  # noqa: E402
from app.modules.rfq.service import expire_due  # noqa: E402


async def main() -> None:
    configure_integrations(settings)  # the mail provider, as the API configures it
    async with SessionLocal() as db:
        closed = await expire_due(db)
        offers = await expire_offers_due(db)
        plans = await expire_due_plans(db)
        due = await offers_to_remind(db)
        owners = [(await owner_contact(db, offer.buyer_business_id), offer, rfq) for offer, rfq in due]
        codes = await purge_old_codes(db)
        lapsed = await lapse_due(db)
        clocks = await sweep_clocks(db)
        missed = await record_missed_notices(db)
        accepted = await accept_expired(db)
        deals_closed, close_blocked = await close_due(db)
        quiet_pairs = await watch_pairs(db)
        calendar = await sweep_calendar(db)
        raised = await security_alerts.check(db)
        alert_lines = [a.message for a in raised]
        for a in raised:
            a.emailed = bool(settings.security_alert_email)
        purged = await retention.purge(db)
        await db.commit()
        if alert_lines and settings.security_alert_email:
            await notifications.deliver_safely(
                notifications.send_security_alerts, to=settings.security_alert_email, alerts=alert_lines,
            )
        # Commits on its own: rows first, then their files.
        cleanup = await data_retention.run(db)
        # Last: a storage outage leaves yesterday for the next run to archive.
        archived = await retention.archive_day(db, (utcnow() - timedelta(days=1)).date())
    for owner, offer, rfq in owners:
        if owner is not None:
            await notifications.deliver_safely(
                notifications.send_offer_expiring, to=owner.email, first_name=notifications.first_name_of(owner.full_name),
                category=rfq.category, rfq_id=str(rfq.id), valid_until=offer.valid_until,
            )
    print(
        f"Expired {closed} request(s), {offers} offer(s) and the credits of {plans} plan(s); "
        f"reminded {len(owners)} buyer(s); deleted {codes} old email code(s); {lapsed} deal(s) had unsigned documents lapse; "
        f"merchanting clocks: {clocks.warned} warning(s), {clocks.defaulted} default(s), {clocks.completed} completed; "
        f"{missed} missed force-majeure notice(s) recorded; {accepted} deal(s) accepted at the end of the claim window; "
        f"{deals_closed} deal(s) closed, {close_blocked} waiting on finance; {quiet_pairs} quiet pair(s) flagged; "
        f"calendar: {calendar.added} added, {calendar.cancelled} cancelled, {calendar.newly_due} newly due; "
        f"security: {len(alert_lines)} alert(s), {sum(purged.values())} old row(s) purged, "
        f"{'archived ' + str(archived.day) if archived.written else 'yesterday already archived'}; "
        + (f"retention: {cleanup.kyb_documents_deleted} KYB document(s), {cleanup.orphans_deleted} orphaned file(s) deleted."
           if cleanup else "retention: ran within the last day.")
    )


if __name__ == "__main__":
    asyncio.run(main())
