from datetime import date

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.exceptions import ApiError, envelope
from app.db.session import get_db
from app.schemas.appointment import appointment_out
from app.services.booking import (
    cancel_appointment, create_appointment, get_appointment, list_appointments,
)

router = APIRouter()


def _parse_day(value: str | None):
    if value is None:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ApiError("INVALID_REQUEST")


@router.post("/appointments", status_code=201)
async def create(request: Request, db: Session = Depends(get_db)):
    try:
        body = await request.json()
    except Exception:
        raise ApiError("INVALID_REQUEST")
    if not isinstance(body, dict):
        raise ApiError("INVALID_REQUEST")
    appt = create_appointment(
        db, body.get("carrier_id"), body.get("start"), body.get("slots"), body.get("reference")
    )
    return JSONResponse(envelope(appointment_out(appt), 201), status_code=201)


@router.get("/appointments")
def list_(request: Request, db: Session = Depends(get_db)):
    q = request.query_params
    status = q.get("status")
    if status is not None and status not in ("BOOKED", "CANCELLED"):
        raise ApiError("INVALID_REQUEST")
    appts = list_appointments(
        db, _parse_day(q.get("date")), q.get("carrier_id") or None, status)
    return envelope([appointment_out(a) for a in appts], 200)


@router.get("/appointments/{appointment_id}")
def get_one(appointment_id: str, db: Session = Depends(get_db)):
    return envelope(appointment_out(get_appointment(db, appointment_id)), 200)


@router.post("/appointments/{appointment_id}/cancel")
def cancel(appointment_id: str, db: Session = Depends(get_db)):
    return envelope(appointment_out(cancel_appointment(db, appointment_id)), 200)
