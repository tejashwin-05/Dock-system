from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.clock import clock
from app.core.exceptions import ApiError
from app.db.session import get_db
from app.models.appointment import AiActionLog, Appointment, BookingDayLock
from app.services.booking import parse_start

router = APIRouter()


@router.post("/_test/reset", status_code=204)
def reset(db: Session = Depends(get_db)):
    db.execute(delete(Appointment))
    db.execute(delete(AiActionLog))
    db.execute(delete(BookingDayLock))
    db.commit()
    clock.reset()
    return Response(status_code=204)


@router.post("/_test/clock", status_code=204)
async def set_clock(request: Request):
    try:
        body = await request.json()
    except Exception:
        raise ApiError("INVALID_REQUEST")
    if not isinstance(body, dict) or "now" not in body:
        raise ApiError("INVALID_REQUEST")
    clock.set(parse_start(body["now"]))
    return Response(status_code=204)
