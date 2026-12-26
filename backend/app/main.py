"""App factory: logging, integrations, middleware, error handlers, routers."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import crypto
from app.core.config import Settings, settings
from app.core.db import engine
from app.core.csrf import CSRFOriginMiddleware
from app.core.headers import SecurityHeadersMiddleware
from app.core.errors import register_exception_handlers
from app.core.logging import RequestContextMiddleware, configure_logging
from app.integrations import email as email_integration
from app.integrations import payments as payments_integration
from app.integrations.fx import FxConfig, configure_fx
from app.integrations.sms import SmsConfig, configure_sms
from app.integrations.storage import LocalStorage, S3Config, S3Storage, configure_storage
from app.modules.accounts.router import branding_router, me_router, onboarding_router
from app.modules.credits.router import wallet_router, webhooks_router
from app.modules.negotiation.router import router as deals_router
from app.modules.contracts.router import router as documents_router
from app.modules.payments.router import router as milestones_router
from app.modules.seller_home.router import router as seller_home_router
from app.modules.banking.router import router as bank_accounts_router
from app.modules.execution.router import router as execution_router
from app.modules.claims.router import router as claims_router
from app.modules.ratings.router import router as ratings_router
from app.modules.circumvention.router import router as circumvention_router
from app.modules.quotes.router import offers_router, quotes_router, rfq_offers_router
from app.modules.rfq.router import matched_router, rfqs_router
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.catalog.router import products_router, public_router, uploads_router
from app.modules.fx.router import router as fx_router
from app.modules.fx.scheduler import FxRefresher
from app.modules.health.router import router as health_router
from app.modules.lookups.router import router as lookups_router
from app.modules.verification.router import router as verification_router
from app.modules.verification.router import public_router as kyb_public_router
from app.modules.verification.router import types_router as kyb_types_router
from app.modules.security_log.recorder import SecurityEventMiddleware
from app.ratelimit import MemoryRateLimitBackend, RateLimiter, configure_limiter

log = logging.getLogger("app")


def configure_integrations(s: Settings) -> None:
    """Wire the app-agnostic integration modules from settings."""
    email_integration.configure(
        email_integration.EmailConfig(
            provider=s.email_provider,
            api_key=s.email_api_key,
            from_address=s.email_from,
            from_name=s.email_from_name,
            reply_to=s.email_reply_to or None,
            outbox_dir=s.email_outbox_path,
            http_timeout_sec=s.email_timeout_sec,
            max_attempts=s.email_max_attempts,
            fallback_to_console=not s.strict_startup,
        )
    )
    configure_sms(
        SmsConfig(
            provider=s.sms_provider,
            outbox_dir=s.sms_outbox_path,
            default_country_code=s.sms_default_country_code,
            otp_length=s.sms_otp_length,
            otp_expiry_minutes=s.sms_otp_expiry_minutes,
            msg91_auth_key=s.sms_msg91_auth_key,
            msg91_otp_template_id=s.sms_msg91_otp_template_id,
            msg91_flow_template_id=s.sms_msg91_flow_template_id,
            msg91_flow_var_name=s.sms_msg91_flow_var_name,
        )
    )
    configure_fx(
        FxConfig(
            providers=s.fx_provider_list,
            http_timeout_sec=s.fx_timeout_sec,
            max_attempts=s.fx_max_attempts,
        )
    )
    payments_integration.configure(
        payments_integration.PaymentsConfig(
            provider=s.payment_provider.strip().lower(),
            key_id=s.razorpay_key_id,
            key_secret=s.razorpay_key_secret,
            webhook_secret=s.razorpay_webhook_secret,
            http_timeout_sec=s.payment_timeout_sec,
        )
    )
    if s.storage_backend.strip().lower() == "s3":
        configure_storage(
            S3Storage(
                S3Config(
                    bucket=s.storage_s3_bucket,
                    region=s.storage_s3_region,
                    endpoint_url=s.storage_s3_endpoint_url,
                    access_key_id=s.storage_s3_access_key_id,
                    secret_access_key=s.storage_s3_secret_access_key,
                )
            )
        )
    else:
        configure_storage(LocalStorage(s.storage_path))

    if s.rate_limit_backend.strip().lower() != "memory":
        log.warning("RATE_LIMIT_BACKEND=%s is not implemented; using in-memory", s.rate_limit_backend)
    configure_limiter(
        RateLimiter(
            MemoryRateLimitBackend(),
            multiplier=s.rate_limit_debug_multiplier if s.debug else 1,
            enabled=s.rate_limit_enabled,
        ),
        trusted_proxies=s.rate_limit_trusted_proxies,
    )


def _lifespan_for(s: Settings):
    @asynccontextmanager
    async def _lifespan(_: FastAPI):
        # Daily exchange-rate refresh: a background task, never on a request.
        refresher = FxRefresher(s.fx_refresh_hours, first_check=s.fx_first_refresh_utc) if s.fx_enabled else None
        if refresher is not None:
            refresher.start()
        try:
            yield
        finally:
            if refresher is not None:
                await refresher.stop()
            await engine.dispose()

    return _lifespan


def docs_urls(s: Settings) -> dict[str, str | None]:
    """The interactive docs and the schema are served only when DEBUG is on."""
    if not s.debug:
        return {"docs_url": None, "redoc_url": None, "openapi_url": None}
    return {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}


def create_app(s: Settings = settings) -> FastAPI:
    configure_logging(s.log_level, s.log_format)
    # A non-debug deployment on development defaults: refused when
    # STRICT_STARTUP is on (go-live), logged and allowed while it is off (A-069).
    if not s.debug and (problems := s.insecure_defaults()):
        if s.strict_startup:
            raise RuntimeError("Insecure configuration with DEBUG=false: " + "; ".join(problems))
        for problem in problems:
            log.warning("insecure_setting %s (refused once STRICT_STARTUP=true)", problem)
    if not s.debug and not s.test_harness:
        for warning in s.startup_warnings():
            log.warning("insecure_setting %s", warning)
    # KYB field encryption: without keys, refused when strict, development keys otherwise.
    if crypto.check_keys(s):
        log.warning("KYB encryption is using the DEVELOPMENT key — set KYB_ENC_KEYS and KYB_HASH_KEY in production.")
    configure_integrations(s)

    app = FastAPI(title="Cor1x API", version="0.3.0", lifespan=_lifespan_for(s), **docs_urls(s))
    register_exception_handlers(app)

    # Innermost: blocks cross-site state-changing requests (see core/csrf.py).
    # Added before CORS so CORS (outer) still decorates its 403 responses.
    app.add_middleware(
        CSRFOriginMiddleware,
        trusted_origins=[*s.cors_origin_list, s.frontend_base],
        allow_localhost=s.debug,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origin_list,
        # Any localhost/127.0.0.1 port — local development only.
        allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?" if s.debug else None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    app.add_middleware(
        SecurityHeadersMiddleware,
        frame_ancestors=[*s.cors_origin_list, s.frontend_base],
        hsts=s.secure_cookies,
    )
    # Inside the request context (it reads the actor) and outside the rest,
    # so a CSRF refusal is logged too (CX-056).
    app.add_middleware(SecurityEventMiddleware)
    app.add_middleware(RequestContextMiddleware)

    # The health check stays unversioned: the platform probes it by a fixed path.
    app.include_router(health_router)
    for router in (
        auth_router,
        onboarding_router,
        me_router,
        seller_home_router,
        verification_router,
        kyb_types_router,
        kyb_public_router,
        products_router,
        public_router,
        fx_router,
        uploads_router,
        branding_router,
        lookups_router,
        wallet_router,
        webhooks_router,
        rfqs_router,
        matched_router,
        quotes_router,
        rfq_offers_router,
        offers_router,
        deals_router,
        documents_router,
        milestones_router,
        bank_accounts_router,
        execution_router,
        claims_router,
        ratings_router,
        circumvention_router,
        admin_router,
    ):
        app.include_router(router, prefix="/v1")
    return app


app = create_app()
