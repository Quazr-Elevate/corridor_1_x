"""Admin console — every route except /admin/login and /admin/logout
requires an admin session with a permission (``deps.require``)."""
from fastapi import APIRouter

from app.modules.admin import (
    admins,
    auth,
    banking,
    claims,
    compliance,
    contracts,
    country_rules,
    credits,
    dashboard,
    docs,
    escrow,
    execution,
    identity,
    kyb_types,
    ledger,
    listing_templates,
    listings,
    negotiation,
    payouts,
    quotes,
    rfqs,
    security,
    users,
)

router = APIRouter(prefix="/admin", tags=["admin"])
router.include_router(auth.router)
router.include_router(dashboard.router)
router.include_router(users.router)
router.include_router(docs.router)
router.include_router(kyb_types.router)
router.include_router(kyb_types.countries_router)
router.include_router(country_rules.router)
router.include_router(listings.router)
router.include_router(listing_templates.router)
router.include_router(admins.router)
router.include_router(identity.router)
router.include_router(credits.router)
router.include_router(rfqs.router)
router.include_router(quotes.router)
router.include_router(negotiation.router)
router.include_router(contracts.router)
router.include_router(ledger.router)
router.include_router(banking.router)
router.include_router(escrow.router)
router.include_router(execution.router)
router.include_router(security.router)
router.include_router(payouts.router)
router.include_router(claims.router)
router.include_router(compliance.router)
