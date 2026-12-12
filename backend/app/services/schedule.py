from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.clock import normalize
from app.models.appointment import Appointment
from app.schemas.appointment import fmt


def daily_schedule(db: Session, day: date) -> list[dict]:
    """Per-hour occupancy from appointment intervals (half-open overlap):
    a 3-hour booking contributes 1 booked door to each of its 3 hours."""
    day_start = datetime.combine(day, time.min, tzinfo=timezone.utc)
    day_end = day_start + timedelta(days=1)
    booked_appts = list(
        db.execute(
            select(Appointment).where(
                Appointment.status == "BOOKED",
                Appointment.start < day_end,
                Appointment.end > day_start,
            )
        ).scalars().all()
    )
    rows = []
    for hour in range(6, 22):
        slot_start = datetime.combine(day, time(hour), tzinfo=timezone.utc)
        slot_end = slot_start + timedelta(hours=1)
        booked = sum(
            1 for a in booked_appts
            if normalize(a.start) < slot_end and normalize(a.end) > slot_start
        )
        rows.append({
            "start": fmt(slot_start),
            "end": fmt(slot_end),
            "booked": booked,
            "free": 2 - booked,
        })
    return rows
