"""Writes the security log as requests finish (CX-056, A-085).

Pure ASGI, inside the request-context middleware so the actor and any
noted download are known. A refusal (403), a rate limit (429) or a download
becomes one ``security_events`` row. Failing to write it is logged and
never changes the response, which has already been sent."""
from __future__ import annotations

import logging
import uuid

from sqlalchemy.exc import SQLAlchemyError
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.db import SessionLocal
from app.core.logging import current_actor, noted_download, request_id_var
from app.core.security import ip_prefix
from app.models.security import SecurityEvent
from app.ratelimit.deps import client_ip

log = logging.getLogger(__name__)

RECORDED = {403: "access_denied", 429: "rate_limited"}


def _actor(value: str) -> tuple[str, uuid.UUID | None]:
    kind, _, raw = value.partition(":")
    if kind in ("user", "admin"):
        try:
            return kind, uuid.UUID(raw)
        except ValueError:
            pass
    return "anonymous", None


def _route(scope: Scope) -> str:
    """The path with each parameter put back as its name, so no identifier
    is kept: ``/v1/admin/docs/{doc_id}/file``. The query string never is."""
    params = {str(v): k for k, v in (scope.get("path_params") or {}).items()}
    segments = [f"{{{params[s]}}}" if s in params else s for s in scope.get("path", "").split("/")]
    return "/".join(segments)[:200]


class SecurityEventMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        status = {"code": 500}

        async def _send(message: Message) -> None:
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
            await send(message)

        await self.app(scope, receive, _send)
        download = noted_download()
        kind = RECORDED.get(status["code"]) or ("download" if download and status["code"] == 200 else None)
        if kind is not None:
            await self._record(scope, kind, status["code"], download if kind == "download" else None)

    async def _record(self, scope: Scope, kind: str, status: int, details: dict | None) -> None:
        actor_type, actor_id = _actor(current_actor())
        event = SecurityEvent(
            id=uuid.uuid4(), kind=kind, actor_type=actor_type, actor_id=actor_id, method=scope.get("method", "")[:8],
            route=_route(scope), status=status, ip_prefix=ip_prefix(client_ip(Request(scope))),
            request_id=request_id_var.get()[:64], details=details,
        )
        try:
            async with SessionLocal() as db:
                db.add(event)
                await db.commit()
        except SQLAlchemyError:
            log.warning("security_event_not_written kind=%s route=%s", kind, event.route, exc_info=True)
