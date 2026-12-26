"""Application settings, loaded from environment variables / backend/.env.

Every path-like setting is anchored to the backend/ directory so the app
behaves the same whether uvicorn is launched from backend/ or from the repo
root (``--app-dir backend``).
"""
from __future__ import annotations

from datetime import time
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

#: backend/ — the anchor for every relative path (DB file, uploads, outbox).
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
_ENV_FILE = BACKEND_DIR / ".env"


def resolve_backend_path(value: str | Path) -> Path:
    """Absolute paths pass through; relative ones are anchored to backend/."""
    p = Path(value)
    return p if p.is_absolute() else (BACKEND_DIR / p).resolve()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE), extra="ignore", case_sensitive=False
    )

    # ─── Database ────────────────────────────────────────────────
    # SQLite for local dev; Postgres (postgres:// URLs are coerced to
    # asyncpg) in production.
    database_url: str = "sqlite+aiosqlite:///./cor1x.db"
    # Postgres: any single statement running longer than this is cancelled,
    # so a stuck query can't hold a pooled connection forever. 0 = no limit.
    db_statement_timeout_ms: int = 15000

    # ─── Web ─────────────────────────────────────────────────────
    # Comma-separated list, e.g. "http://localhost:3000,https://cor1x.com"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    # Public base URL of the frontend (used to build links in emails and
    # redirects). Defaults to the first CORS origin.
    frontend_base_url: str = ""

    # When true: relaxed rate limits, the dev-only ``devCode`` in the
    # signup-code response, insecure cookies and the development KYB key.
    # Off by default so a deployment that forgets it is safe; local
    # backend/.env sets DEBUG=true.
    debug: bool = False

    # Set true on ANY HTTPS deployment where the frontend and backend are on
    # different sites (e.g. two *.up.railway.app subdomains) so cookies are
    # issued as `SameSite=None; Secure`. Leave false for http://localhost.
    cross_site_cookies: bool = False
    # Mark session cookies ``Secure`` (HTTPS only). Unset → on whenever
    # DEBUG is off. Always on with CROSS_SITE_COOKIES.
    cookie_secure: bool | None = None

    # ─── Logging ─────────────────────────────────────────────────
    log_level: str = "INFO"
    # "kv" (key=value, human friendly) or "json" (one JSON object per line).
    log_format: str = "kv"

    # ─── Admin console ───────────────────────────────────────────
    # Bootstrap only: while ``admin_users`` is empty, signing in with these
    # creates the first super admin. Generate the hash with:
    #   python -c "import bcrypt; print(bcrypt.hashpw(b'yourpass', bcrypt.gensalt()).decode())"
    admin_email: str = "admin@cor1x.local"
    admin_password_hash: str = ""
    admin_session_idle_minutes: int = 30
    admin_session_max_hours: int = 8
    # Comma-separated IPs / CIDRs allowed to use the admin console, e.g.
    # "203.0.113.7,198.51.100.0/24". Empty = no restriction.
    admin_ip_allowlist: str = ""

    # ─── User sessions ───────────────────────────────────────────
    # Keys email-code hashes. ROTATE in prod; the app refuses to start with
    # the dev default when DEBUG is off.
    session_secret: str = "dev-only-session-secret-change-me"
    # Earlier SESSION_SECRETs, comma-separated: they still check codes sent
    # before a rotation, never sign new ones (CX-035). Empty once every
    # code issued under them has expired (30 minutes is enough).
    session_secret_previous: str = ""
    user_session_idle_hours: int = 12
    user_session_max_days: int = 7
    # Traders may be signed in on this many devices at once; the oldest is
    # signed out by the next sign-in (A-044). Admins always have one.
    user_max_sessions: int = 5

    # Shown in lockout messages ("contact support").
    support_email: str = "enquiry@corridor1x.com"
    # Corridor One X as it is named in LOIs and contracts (A-081).
    corridor_legal_name: str = "Corridor One X (legal entity name to be confirmed)"
    corridor_address: str = "Registered address to be confirmed"
    # Contracts worth more than this (in USD) wait for a lawyer before they are
    # sent (CX-109). A placeholder until the client sets it.
    legal_review_threshold_usd: int = 250000
    # Where sellers send samples (CX-102); shown to the seller of a deal only.
    sample_hub_address: str = "Corridor One X sample desk — address to be confirmed by operations"

    # ─── Security log and alerts (CX-056, CX-046, A-085) ─────────
    # How long security_events and auth_events are kept. CERT-In wants at
    # least 180 days; a smaller value is refused at start-up.
    security_log_retention_days: int = 365
    # Daily archive of the security tables to the storage bucket, under this prefix.
    security_log_archive_prefix: str = "security-logs"
    # Who is emailed an alert; empty means the Tower panel only.
    security_alert_email: str = ""
    # Alert when a count in the last hour reaches these. Placeholders to tune
    # once real traffic is seen.
    alert_failed_logins_per_hour: int = 20
    alert_failed_logins_per_account_hour: int = 5
    alert_refusals_per_actor_hour: int = 30
    alert_reveals_per_admin_hour: int = 40
    alert_downloads_per_actor_hour: int = 50

    @field_validator("security_log_retention_days")
    @classmethod
    def _at_least_the_cert_in_floor(cls, v: int) -> int:
        if v < 180:
            raise ValueError("SECURITY_LOG_RETENTION_DAYS must be at least 180 (CERT-In).")
        return v

    # ─── Payments for credit plans (app/integrations/payments) ───
    # none → checkout is off (503). test → no network, development only.
    # razorpay → live; needs the three values below.
    payment_provider: str = "none"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    payment_timeout_sec: float = 10.0
    # Days a lapsed plan keeps its benefits before the company reads as Free.
    plan_grace_days: int = 7

    # ─── Retired features ────────────────────────────────────────
    # Contact reveal hands a buyer the seller's name and email, which the
    # trading-desk model forbids (A-026). Off; the code goes one sprint
    # after S4 (CX-083).
    contact_reveal_enabled: bool = False

    # ─── KYB field encryption (app/core/crypto.py) ───────────────
    # Comma-separated ``version:base64key`` list of 32-byte AES keys. The
    # highest version encrypts new values; every listed version decrypts.
    # Generate a key: python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"
    # Required when DEBUG=false; development falls back to a marked local key.
    kyb_enc_keys: str = ""
    # Separate base64 32-byte key for the duplicate-check hash (value_hash).
    kyb_hash_key: str = ""
    # Earlier KYB_HASH_KEYs, comma-separated base64. They only match, never
    # write; scripts/rotate_keys.py moves stored hashes to KYB_HASH_KEY. Keep
    # them listed: a deleted company's free-quota row stays under its old
    # hash, which can't be recomputed without the number (A-080).
    kyb_hash_key_previous: str = ""

    # ─── Email (app/integrations/email) ──────────────────────────
    email_provider: str = "console"  # console | resend | brevo
    email_api_key: str = ""
    email_from: str = "enquiry@corridor1x.com"
    email_from_name: str = "Corridor One X"
    email_reply_to: str = ""
    email_outbox_dir: str = "outbox"
    email_max_attempts: int = 3
    email_timeout_sec: float = 10.0

    # ─── SMS (app/integrations/sms) — not wired to endpoints yet ──
    sms_provider: str = "console"  # console | msg91
    sms_outbox_dir: str = "outbox/sms"
    sms_msg91_auth_key: str = ""
    sms_msg91_otp_template_id: str = ""
    sms_msg91_flow_template_id: str = ""
    sms_msg91_flow_var_name: str = "message"
    sms_default_country_code: str = "91"
    sms_otp_length: int = 6
    sms_otp_expiry_minutes: int = 10

    # ─── Storage (app/integrations/storage) ──────────────────────
    storage_backend: str = "local"  # local | s3
    storage_dir: str = "uploads"  # local backend root (relative → backend/)
    storage_s3_bucket: str = ""
    storage_s3_region: str = ""
    storage_s3_endpoint_url: str = ""  # e.g. Cloudflare R2 endpoint
    storage_s3_access_key_id: str = ""
    storage_s3_secret_access_key: str = ""

    # ─── Rate limiting (app/ratelimit) ───────────────────────────
    rate_limit_enabled: bool = True
    rate_limit_backend: str = "memory"  # memory (redis: planned)
    rate_limit_redis_url: str = ""
    # Limits are multiplied by this factor when DEBUG=true (still enforced).
    rate_limit_debug_multiplier: int = 10
    # How many proxies we run in front of the API (each appends to
    # X-Forwarded-For). The client IP is read that many entries from the
    # RIGHT, so a client-supplied header can't spoof it. 0 = ignore the
    # header and use the socket peer (local dev, direct calls).
    # Railway edge → API: 1. Railway edge → frontend /api proxy → API: 2.
    rate_limit_trusted_proxies: int = 0

    # ─── Exchange rates (app/integrations/fx) ────────────────────
    # Background refresh in the API process (on start when today's rates
    # are missing, then every FX_REFRESH_HOURS). scripts/refresh_rates.py
    # does the same from cron.
    fx_enabled: bool = True
    # Optional UTC time for the first check on deployments that must not write at boot.
    fx_first_refresh_utc: time | None = None
    # Tried in order per currency: frankfurter | fawazahmed0 | static
    fx_providers: str = "frankfurter,fawazahmed0"
    # Listing + display currencies. Must match ck_users_display_currency.
    fx_supported_currencies: str = "INR,AED,USD"
    fx_refresh_hours: float = 24
    fx_timeout_sec: float = 10.0
    fx_max_attempts: int = 3
    # A fetched rate that moves more than this vs the last stored one is
    # rejected (logged; the last rate is kept).
    fx_max_change_pct: float = 20.0

    # ─── Lookups (pincode / IFSC) ────────────────────────────────
    # When true, lookups return canned data instead of calling the
    # upstream APIs (offline dev). Never enable in production.
    lookups_stub: bool = False

    # ─── Startup checks ──────────────────────────────────────────
    # Off while Railway is a test environment (A-069): with DEBUG off, every
    # check in insecure_defaults() and missing KYB keys are logged as
    # warnings and the server starts. Set STRICT_STARTUP=true at go-live and
    # they refuse to start again.
    strict_startup: bool = False

    # ─── Test suite ──────────────────────────────────────────────
    # Set by tests/conftest.py only. Lets the suite run with DEBUG off on
    # SQLite, the console mailer and plain-HTTP cookies. Never set it on a server.
    test_harness: bool = False

    # ─── Derived ─────────────────────────────────────────────────

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def secure_cookies(self) -> bool:
        if self.cross_site_cookies:
            return True
        return (not self.debug) if self.cookie_secure is None else self.cookie_secure

    @property
    def admin_ip_allowlist_entries(self) -> list[str]:
        return [e.strip() for e in self.admin_ip_allowlist.split(",") if e.strip()]

    def insecure_defaults(self) -> list[str]:
        """Settings still at a development default (refused when DEBUG is off)."""
        problems = []
        if self.session_secret.startswith("dev-only") or len(self.session_secret) < 32:
            problems.append("SESSION_SECRET (set 32+ random characters)")
        if self.lookups_stub:
            problems.append("LOOKUPS_STUB must be false")
        # The test suite runs with DEBUG off on SQLite, plain-HTTP cookies and
        # the console mailer; nothing else is exempt.
        if not self.test_harness:
            if self.is_sqlite:
                problems.append("DATABASE_URL points at SQLite; use Postgres")
            if self.cookie_secure is False and not self.cross_site_cookies:
                problems.append("COOKIE_SECURE=false sends the session cookie over plain HTTP")
        if not self.rate_limit_enabled:
            problems.append("RATE_LIMIT_ENABLED must be true")
        provider = self.payment_provider.strip().lower()
        if provider == "test":
            problems.append("PAYMENT_PROVIDER=test accepts self-signed payments; use razorpay or none")
        if provider == "razorpay" and not (
            self.razorpay_key_id and self.razorpay_key_secret and len(self.razorpay_webhook_secret) >= 16
        ):
            problems.append("RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a 16+ character RAZORPAY_WEBHOOK_SECRET")
        return problems

    def startup_warnings(self) -> list[str]:
        """Settings a non-debug server may run with for now, but shouldn't
        for long (A-068): logged at startup instead of refused."""
        warnings = []
        if self.email_provider.strip().lower() == "console":
            warnings.append(
                "EMAIL_PROVIDER=console writes every email, sign-in codes included, to the log; "
                "set resend or brevo before real users sign up"
            )
        return warnings

    @property
    def frontend_base(self) -> str:
        base = self.frontend_base_url.strip() or (
            self.cors_origin_list[0] if self.cors_origin_list else "http://localhost:3000"
        )
        return base.rstrip("/")

    @property
    def fx_provider_list(self) -> tuple[str, ...]:
        return tuple(p.strip().lower() for p in self.fx_providers.split(",") if p.strip())

    @property
    def fx_currency_list(self) -> tuple[str, ...]:
        """Supported ISO 4217 codes, upper-cased, USD always included."""
        codes = [c.strip().upper() for c in self.fx_supported_currencies.split(",") if c.strip()]
        if "USD" not in codes:
            codes.append("USD")
        return tuple(dict.fromkeys(codes))

    @property
    def storage_path(self) -> Path:
        return resolve_backend_path(self.storage_dir)

    @property
    def email_outbox_path(self) -> Path:
        return resolve_backend_path(self.email_outbox_dir)

    @property
    def sms_outbox_path(self) -> Path:
        return resolve_backend_path(self.sms_outbox_dir)

    @property
    def is_sqlite(self) -> bool:
        return self.resolved_database_url.startswith("sqlite")

    @property
    def resolved_database_url(self) -> str:
        """Normalize DATABASE_URL for the async stack.

        1. Coerce Postgres URLs to the asyncpg driver (managed providers hand
           out ``postgres://``/``postgresql://``) and strip libpq-only query
           params like ``sslmode`` that asyncpg rejects.
        2. Anchor relative SQLite paths to backend/.
        """
        url = self.database_url
        if url.startswith("postgres://") or url.startswith("postgresql://"):
            url = "postgresql+asyncpg://" + url.split("://", 1)[1]
        if url.startswith("postgresql+asyncpg://"):
            return url.split("?", 1)[0]

        prefix = "sqlite+aiosqlite:///./"
        if url.startswith(prefix):
            return f"sqlite+aiosqlite:///{BACKEND_DIR / url[len(prefix):]}"
        return url


settings = Settings()
