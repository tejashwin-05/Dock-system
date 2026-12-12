from datetime import date

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.exceptions import ApiError, envelope
from app.db.session import get_db
from app.services.schedule import daily_schedule

router = APIRouter()


@router.get("/schedule")
def schedule(request: Request, db: Session = Depends(get_db)):
    raw = request.query_params.get("date")
    if not raw:
        raise ApiError("INVALID_REQUEST")
    try:
        day = date.fromisoformat(raw)
    except ValueError:
        raise ApiError("INVALID_REQUEST")
    return envelope(daily_schedule(db, day), 200)
