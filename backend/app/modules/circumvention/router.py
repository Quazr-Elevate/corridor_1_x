"""/deals/{code}/approach-reports and /me/approach-reports (CX-127, A-088).
What the trader writes goes to the desk only, so it isn't leak-filtered:
the other side's message or number may be the evidence."""
from __future__ import annotations

from fastapi import APIRouter

from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.circumvention import service
from app.modules.circumvention.schemas import ApproachReportIn, OwnReportOut
from app.shared.schemas import ItemList, item_list

router = APIRouter(tags=["deals"])


def _own(r, code: str) -> OwnReportOut:
    return OwnReportOut(id=str(r.id), deal_code=code, status=r.status, description=r.description, credited=r.credited,
                        created_at=r.created_at, decided_at=r.decided_at)


@router.post("/deals/{code}/approach-reports", response_model=OwnReportOut, response_model_by_alias=True,
             status_code=201)
async def report_approach(code: str, payload: ApproachReportIn, user: CurrentUser, db: DbSession) -> OwnReportOut:
    """The other side of this deal asked to trade directly. If the desk confirms it, you earn credits."""
    item = await service.report(db, user, code, payload.description)
    await db.commit()
    return _own(item, code.strip().upper())


@router.get("/me/approach-reports", response_model=ItemList[OwnReportOut], response_model_by_alias=True)
async def own_reports(user: CurrentUser, db: DbSession) -> ItemList[OwnReportOut]:
    return item_list([_own(r, d.code) for r, d in await service.own_reports(db, user)])
