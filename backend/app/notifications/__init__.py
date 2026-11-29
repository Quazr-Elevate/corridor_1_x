"""Transactional notifications.

Owns message content (Jinja2 templates in ``templates/``: ``<name>.html`` +
``<name>.txt``) and delivery through the email integration. Routers and
services call the typed functions below and never build email bodies.

* ``send_*`` functions raise on delivery failure (use when the caller must
  know, e.g. the signup code mail).
* :func:`deliver_safely` wraps any of them for ``BackgroundTasks`` — it
  logs failures instead of raising.
"""
from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from datetime import datetime
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

from app.core.config import settings
from app.core.security import frontend_url
from app.integrations.email import send_email

log = logging.getLogger("app.notifications")

_TEMPLATES = Path(__file__).resolve().parent / "templates"

_env = Environment(
    loader=FileSystemLoader(str(_TEMPLATES)),
    autoescape=select_autoescape(enabled_extensions=("html",), default_for_string=False),
    undefined=StrictUndefined,
    keep_trailing_newline=True,
)


def render(name: str, **context: Any) -> tuple[str, str]:
    """Return ``(html, text)`` for template ``name``."""
    return _env.get_template(f"{name}.html").render(**context), _env.get_template(f"{name}.txt").render(**context)


async def _send(to: str, subject: str, template: str, **context: Any) -> None:
    html, text = render(template, **context)
    await send_email(to=to, subject=subject, html=html, text=text)


def first_name_of(full_name: str | None) -> str:
    parts = (full_name or "").split()
    return parts[0] if parts else "there"


# ── Typed messages ───────────────────────────────────────────────────


async def send_signup_code(*, to: str, code: str, valid_minutes: int) -> None:
    await _send(
        to,
        f"{code} is your Cor1x verification code",
        "signup_code",
        code=code,
        email=to,
        valid_minutes=valid_minutes,
    )


async def send_password_reset_code(*, to: str, code: str, first_name: str, valid_minutes: int) -> None:
    await _send(
        to,
        f"{code} is your Cor1x password reset code",
        "password_reset_code",
        code=code,
        first_name=first_name,
        valid_minutes=valid_minutes,
        support_email=settings.support_email,
    )


def _when(moment: datetime) -> str:
    return moment.strftime("%d %b %Y, %H:%M UTC")


async def send_password_changed(*, to: str, first_name: str, changed_at: datetime) -> None:
    await _send(
        to,
        "Your Cor1x password was changed",
        "password_changed",
        first_name=first_name,
        when=_when(changed_at),
        reset_url=frontend_url("/forgot-password"),
        support_email=settings.support_email,
    )


async def send_new_device_signin(*, to: str, first_name: str, device: str, signed_in_at: datetime) -> None:
    await _send(
        to,
        "New sign-in to your Cor1x account",
        "new_device_signin",
        first_name=first_name,
        device=device,
        when=_when(signed_in_at),
        reset_url=frontend_url("/forgot-password"),
        support_email=settings.support_email,
    )


async def send_verification_approved(*, to: str, first_name: str) -> None:
    await _send(
        to,
        "You're verified on Cor1x",
        "verification_approved",
        first_name=first_name,
        dashboard_url=frontend_url("/dashboard"),
    )


async def send_rfq_matched(*, to: str, first_name: str, category: str) -> None:
    """Tell a seller the desk matched a request to them. Names the category
    only: the request itself is read in the app."""
    await _send(
        to,
        "A buyer request matches your listing",
        "rfq_matched",
        first_name=first_name,
        category=category,
        rfq_url=frontend_url("/dashboard/requests"),
    )


def _day(d) -> str:
    return d.strftime("%d %b %Y").lstrip("0")


async def send_offer_published(*, to: str, first_name: str, category: str, rfq_id: str, valid_until) -> None:
    """Tell a buyer an offer is waiting (CX-183). No price, no seller: those
    are read in the app."""
    await _send(
        to,
        f"You have an offer on your {category} request",
        "offer_published",
        first_name=first_name,
        category=category,
        when=_day(valid_until),
        rfq_url=frontend_url(f"/dashboard/requests/{rfq_id}"),
    )


async def send_offer_expiring(*, to: str, first_name: str, category: str, rfq_id: str, valid_until) -> None:
    await _send(
        to,
        f"Your {category} offer ends {_day(valid_until)}",
        "offer_expiring",
        first_name=first_name,
        category=category,
        when=_day(valid_until),
        rfq_url=frontend_url(f"/dashboard/requests/{rfq_id}"),
    )


async def send_quote_forwarded(*, to: str, first_name: str, category: str, rfq_id: str) -> None:
    """Tell a seller their quote went to the buyer as an offer. Not the
    selling price: that is the desk's."""
    await _send(
        to,
        f"Your {category} quote has gone to the buyer",
        "quote_forwarded",
        first_name=first_name,
        category=category,
        rfq_url=frontend_url(f"/dashboard/requests/matched/{rfq_id}"),
    )


async def send_offer_chosen(*, to: str, first_name: str, category: str, deal_code: str, rfq_id: str) -> None:
    """Tell a seller the buyer went ahead with their offer (A-074). No buyer
    name, no price."""
    await _send(
        to,
        f"The buyer chose your offer on the {category} request",
        "offer_chosen",
        first_name=first_name,
        category=category,
        deal_code=deal_code,
        rfq_url=frontend_url(f"/dashboard/requests/matched/{rfq_id}"),
    )


async def send_quote_not_taken(*, to: str, first_name: str, category: str) -> None:
    """Tell a seller the buyer went ahead with another offer (CX-183)."""
    await _send(to, f"Your {category} quote wasn't taken this time", "quote_not_taken",
                first_name=first_name, category=category)


async def send_chat_message(*, to: str, first_name: str, deal_code: str) -> None:
    """A new message on a deal. No text from the chat: it is read in the app."""
    await _send(
        to,
        f"New message on {deal_code}",
        "chat_message",
        first_name=first_name,
        deal_code=deal_code,
        dashboard_url=frontend_url("/dashboard/requests"),
    )


async def send_sample_requested(*, to: str, first_name: str, deal_code: str) -> None:
    """Ask the seller to send a sample to the hub (CX-102). The hub address
    is in the app, on the deal."""
    await _send(to, f"Please send a sample for {deal_code}", "sample_requested",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_sample_forwarded(*, to: str, first_name: str, deal_code: str) -> None:
    await _send(to, f"Your sample for {deal_code} is on its way", "sample_forwarded",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_sample_reviewed(*, to: str, first_name: str, deal_code: str) -> None:
    await _send(to, f"The buyer has reviewed the sample for {deal_code}", "sample_reviewed",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_term_sheet_issued(*, to: str, first_name: str, deal_code: str) -> None:
    """A version is ready to read and accept (CX-103). No terms in the email."""
    await _send(to, f"A term sheet for {deal_code} is ready for you", "term_sheet_issued",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_term_sheet_agreed(*, to: str, first_name: str, deal_code: str) -> None:
    await _send(to, f"The term sheet for {deal_code} is agreed", "term_sheet_agreed",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_document_to_sign(*, to: str, first_name: str, deal_code: str) -> None:
    """An LOI or contract is ready to read and sign (A-081). No terms in the email."""
    await _send(to, f"A document for {deal_code} is ready to sign", "document_to_sign",
                first_name=first_name, deal_code=deal_code, dashboard_url=frontend_url("/dashboard/requests"))


async def send_verification_rejected(*, to: str, first_name: str, reason: str) -> None:
    await _send(
        to,
        "Your Cor1x verification needs changes",
        "verification_rejected",
        first_name=first_name,
        reason=reason,
        account_url=frontend_url("/dashboard/account"),
    )


async def send_country_changed(*, to: str, first_name: str, country: str, documents: list[str]) -> None:
    """Tell a business that staff changed its country, and which documents
    the new country asks for."""
    await _send(
        to,
        f"Your Cor1x business country is now {country}",
        "country_changed",
        first_name=first_name,
        country=country,
        documents=documents,
        account_url=frontend_url("/dashboard/account"),
        support_email=settings.support_email,
    )


async def send_doc_rejected(*, to: str, first_name: str, cert_type: str, reason: str) -> None:
    await _send(
        to,
        f"Action needed: your {cert_type} was not accepted",
        "doc_rejected",
        first_name=first_name,
        cert_type=cert_type,
        reason=reason,
        account_url=frontend_url("/dashboard/account"),
    )


async def send_security_alerts(*, to: str, alerts: list[str]) -> None:
    """Operations: what crossed an unusual-activity threshold (CX-046)."""
    await _send(to, f"Cor1x security: {len(alerts)} alert{'' if len(alerts) == 1 else 's'}", "security_alerts",
                alerts=alerts, dashboard_url=frontend_url("/admin"))


async def deliver_safely(fn: Callable[..., Awaitable[None]], /, **kwargs: Any) -> None:
    """Run a ``send_*`` function, logging (not raising) failures. Intended
    for ``background_tasks.add_task(deliver_safely, send_x, **kwargs)``."""
    try:
        await fn(**kwargs)
    except Exception:  # noqa: BLE001
        log.exception("notification_failed fn=%s to=%s", getattr(fn, "__name__", fn), kwargs.get("to"))


__all__ = [
    "deliver_safely",
    "first_name_of",
    "render",
    "send_country_changed",
    "send_doc_rejected",
    "send_new_device_signin",
    "send_security_alerts",
    "send_password_changed",
    "send_password_reset_code",
    "send_verification_approved",
    "send_verification_rejected",
    "send_signup_code",
]
