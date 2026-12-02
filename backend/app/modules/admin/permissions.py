"""Admin roles → permissions (deny by default).

Every admin route depends on :func:`app.modules.admin.deps.require` with
one permission; ``tests/test_admin_permissions.py`` fails if a route under
``/admin`` has none. Add a role by adding a row to ``ROLE_PERMISSIONS``.
"""
from __future__ import annotations

import enum

from app.models.admin_user import AdminRole


class Perm(str, enum.Enum):
    dashboard_view = "dashboard.view"
    users_view = "users.view"
    users_edit = "users.edit"  # edit a business's profile fields
    kyb_review = "kyb.review"  # verify / reject businesses and documents
    kyb_sensitive_view = "kyb.sensitive_view"  # reveal full numbers, open files
    catalog_view = "catalog.view"  # countries + document types (read)
    catalog_manage = "catalog.manage"  # create / edit countries, document types, listing templates
    listings_review = "listings.review"  # approve / reject listings, set certificate visibility
    listings_override = "listings.override"  # approve a listing the leak filter flagged, with a reason
    accounts_security = "accounts.security"  # unlock traders, sign them out
    admins_manage = "admins.manage"  # create / edit / unlock admin accounts
    rfqs_triage = "rfqs.triage"  # work the RFQ queue: matches, confirm, reject, hold
    margin_approve = "margin.approve"  # accept a cost sheet whose margin is under the floor
    trade_configure = "trade.configure"  # held countries and the desk's settings
    credits_manage = "credits.manage"  # set credit prices and plans
    identity_unmask = "identity.unmask"  # turn a company code back into a name, with a reason
    suspension_lift = "suspensions.lift"  # let a company suspended for leak strikes trade again (A-075)
    finance_view = "finance.view"  # the trade ledger and a deal's books (M5)
    ledger_correct = "ledger.correct"  # reverse a ledger posting (finance manager)
    statements_work = "statements.work"  # import bank statements, match or set aside lines (finance)
    bank_accounts_verify = "bank_accounts.verify"  # verify or reject a business's bank account (finance manager)
    bank_accounts_reveal = "bank_accounts.reveal"  # see a full account number and holder (finance manager, audited)
    documents_sign = "documents.sign"  # countersign LOIs and contracts for Corridor One X (A-081)
    templates_approve = "templates.approve"  # record a lawyer's approval of a template version (CX-108)
    samples_handle = "samples.handle"  # record a sample's hops at the hub: received, sealed, forwarded (CX-102)
    releases_view = "releases.view"  # see escrow releases waiting for approval (finance, logistics)
    releases_request = "releases.request"  # ask for an escrow release (finance, CX-113)
    releases_approve_finance = "releases.approve_finance"  # the finance approval of a release (finance manager)
    releases_approve_logistics = "releases.approve_logistics"  # the logistics approval of a release (logistics)
    alerts_acknowledge = "alerts.acknowledge"  # mark a merchanting alert as seen (finance, CX-114)
    payouts_request = "payouts.request"  # ask for a seller payout and record it paid (finance, CX-121)
    payouts_approve = "payouts.approve"  # one of the two approvals of a seller payout (finance manager)
    deals_settle = "deals.settle"  # settle and close an accepted deal once its books net (finance, CX-122)
    execution_view = "execution.view"  # a deal's production, inspection and shipment (logistics, desk, finance; CX-115)
    execution_manage = "execution.manage"  # move a deal through production, inspection and shipment (logistics)
    claims_manage = "claims.manage"  # move a buyer's claim up the ladder, add child claims and evidence (desk, CX-124)
    claims_approve_shortfall = "claims.approve_shortfall"  # let a claim settle above what will be recovered (finance manager)
    circumvention_decide = "circumvention.decide"  # confirm or reject a direct-approach report, lift a flag (desk manager, CX-127)
    calendar_manage = "calendar.manage"  # add, complete and cancel compliance obligations (CX-128)
    security_view = "security.view"  # unusual-activity alerts (super admin, CX-046)
    security_acknowledge = "security.acknowledge"  # mark a security alert as looked into (super admin)


REVIEWER = frozenset({
    Perm.dashboard_view,
    Perm.users_view,
    Perm.users_edit,
    Perm.kyb_review,
    Perm.kyb_sensitive_view,
    Perm.catalog_view,
    Perm.listings_review,
})

#: The trade desk works deals from company codes; it has no KYB or
#: directory access, so it cannot read a name without ``identity.unmask``.
TRADE_DESK = frozenset({
    Perm.dashboard_view, Perm.rfqs_triage, Perm.samples_handle, Perm.execution_view, Perm.claims_manage,
})
#: A desk manager also approves what a desk user may not approve alone.
DESK_MANAGER = TRADE_DESK | {
    Perm.margin_approve, Perm.suspension_lift, Perm.documents_sign, Perm.circumvention_decide, Perm.calendar_manage,
}

#: Finance works the books from company codes, like the desk (A-083).
FINANCE = frozenset({
    Perm.dashboard_view, Perm.finance_view, Perm.statements_work, Perm.releases_view, Perm.releases_request,
    Perm.alerts_acknowledge, Perm.execution_view, Perm.payouts_request, Perm.deals_settle,
})
FINANCE_MANAGER = FINANCE | {
    Perm.ledger_correct, Perm.bank_accounts_verify, Perm.bank_accounts_reveal, Perm.releases_approve_finance,
    Perm.payouts_approve, Perm.claims_approve_shortfall, Perm.calendar_manage,
}
#: Logistics confirms the goods side of an escrow release (A-084).
LOGISTICS = frozenset({
    Perm.dashboard_view, Perm.releases_view, Perm.releases_approve_logistics, Perm.execution_view,
    Perm.execution_manage,
})

ROLE_PERMISSIONS: dict[AdminRole, frozenset[Perm]] = {
    AdminRole.super_admin: frozenset(Perm),
    AdminRole.reviewer: REVIEWER,
    AdminRole.trade_desk: TRADE_DESK,
    AdminRole.desk_manager: DESK_MANAGER,
    AdminRole.finance: FINANCE,
    AdminRole.finance_manager: FINANCE_MANAGER,
    AdminRole.logistics: LOGISTICS,
}


def permissions_for(role: AdminRole) -> frozenset[Perm]:
    return ROLE_PERMISSIONS.get(role, frozenset())
