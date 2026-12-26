"""Seller Home, scoped exclusively to the signed-in business."""
from fastapi import APIRouter, Query, Response

from app.modules.auth.deps import CurrentUser, DbSession
from app.modules.seller_home import service
from app.modules.seller_home.schemas import Group, Period, SellerHome, SellerQueue

router = APIRouter(prefix="/me/seller-home", tags=["seller-home"])


@router.get("", response_model=SellerHome, response_model_by_alias=True)
async def seller_home(user: CurrentUser, db: DbSession, response: Response, period: Period = "30d") -> SellerHome:
    response.headers["Cache-Control"] = "private, no-store"
    return await service.summary(db, user.business_id, period)


@router.get("/items", response_model=SellerQueue, response_model_by_alias=True)
async def seller_items(
    user: CurrentUser, db: DbSession, response: Response, group: Group, period: Period = "30d",
    limit: int = Query(30, ge=1, le=100), offset: int = Query(0, ge=0),
) -> SellerQueue:
    response.headers["Cache-Control"] = "private, no-store"
    return await service.items(db, user.business_id, group, period, limit, offset)
