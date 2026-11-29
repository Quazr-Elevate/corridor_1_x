"""/admin/security-alerts — unusual activity, for the super admin (CX-046, A-085)."""
from __future__ import annotations

from fastapi import APIRouter

from app.core.security import parse_uuid
from app.models.security import SecurityAlert
from app.modules.admin import service as audit
from app.modules.admin.deps import CanAcknowledgeSecurity, CanViewSecurity
from app.modules.auth.deps import DbSession
from app.modules.security_log import alerts
from app.modules.security_log.schemas import SecurityAlertOut
from app.shared.schemas import ItemList, item_list

router = APIRouter()


def _out(a: SecurityAlert) -> SecurityAlertOut:
    return SecurityAlertOut(id=str(a.id), check_name=a.check_name, subject=a.subject, count=a.count,
                            threshold=a.threshold, message=a.message, window_start=a.window_start,
                            created_at=a.created_at)


@router.get("/security-alerts", response_model=ItemList[SecurityAlertOut], response_model_by_alias=True)
async def security_alerts(_: CanViewSecurity, db: DbSession) -> ItemList[SecurityAlertOut]:
    """Alerts nobody has acknowledged yet, newest first."""
    return item_list([_out(a) for a in await alerts.open_alerts(db)])


@router.post("/security-alerts/{alert_id}/acknowledge", response_model=SecurityAlertOut, response_model_by_alias=True)
async def acknowledge_security_alert(alert_id: str, admin: CanAcknowledgeSecurity, db: DbSession) -> SecurityAlertOut:
    alert = await alerts.acknowledge(db, admin.id, parse_uuid(alert_id))
    audit.record_action(db, admin=admin, action="security.alert_acknowledged", target_type="security_alert",
                        target_id=alert.id, details={"check": alert.check_name})
    await db.commit()
    return _out(alert)
