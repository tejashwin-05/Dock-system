from __future__ import annotations

from datetime import datetime, timezone

from app.models.appointment import Appointment


def fmt(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    dt = dt.astimezone(timezone.utc)
    text = dt.strftime("%Y-%m-%dT%H:%M:%S")
    if dt.microsecond:
        text += f".{dt.microsecond:06d}".rstrip("0")
    return text + "Z"


def appointment_out(a: Appointment) -> dict:
    return {
        "appointment_id": a.appointment_id,
        "carrier_id": a.carrier_id,
        "reference": a.reference,
        "start": fmt(a.start),
        "end": fmt(a.end),
        "slots": a.slots,
        "door": a.door,
        "status": a.status,
        "created_at": fmt(a.created_at),
    }
