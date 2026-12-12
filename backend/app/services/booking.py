"""Booking engine.

Concurrency strategy (the hard part of this assignment):
check-then-insert is a race, so every mutating operation runs inside a
transaction that first locks the per-UTC-day row in booking_day_locks with
SELECT ... FOR UPDATE. Competing transactions for the same day block until
the holder commits, then re-read state — so the carrier-quota check, door
availability check and insert are atomic with respect to each other.

For SQLite (local dev/tests, which have no row locking) a process-wide lock
provides the same serialization.
"""
from __future__ import annotations

import threading
import uuid
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clock import clock, normalize
from app.core.exceptions import ApiError
from app.models.appointment import Appointment, BookingDayLock

OPEN_HOUR, CLOSE_HOUR, MAX_SLOTS = 6, 22, 6
_process_lock = threading.RLock()


@contextmanager
def _serialized(db: Session):
    """Serialize on MySQL via the day-lock row (taken by _lock_day);
    fall back to a process lock for SQLite."""
    if db.bind is not None and db.bind.dialect.name == "mysql":
        yield
    else:
        with _process_lock:
            yield


def _ensure_day_lock(db: Session, day: date) -> None:
    try:
        with db.begin_nested():
            db.add(BookingDayLock(booking_date=day))
            db.flush()
    except IntegrityError:
        db.rollback()  # row already exists; caller continues in a fresh txn state


def _lock_day(db: Session, day: date) -> None:
    _ensure_day_lock(db, day)
    db.execute(
        select(BookingDayLock).where(BookingDayLock.booking_date == day).with_for_update()
    ).scalar_one_or_none()


# ---------------- validation (no DB state needed) ----------------

def parse_start(value) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ApiError("INVALID_REQUEST")
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        raise ApiError("INVALID_TIMESTAMP")
    return normalize(parsed)


def validate_booking_fields(carrier_id, start_raw, slots):
    """Returns (carrier_id, start, end). Raises contract ApiErrors."""
    if not isinstance(carrier_id, str) or not carrier_id.strip():
        raise ApiError("INVALID_REQUEST")
    if isinstance(slots, bool) or not isinstance(slots, int) or not (1 <= slots <= 3):
        raise ApiError("INVALID_SLOTS")
    start = parse_start(start_raw)
    if start.minute or start.second or start.microsecond:
        raise ApiError("INVALID_START")
    if start <= clock.now():
        raise ApiError("START_IN_PAST")
    end = start + timedelta(hours=slots)
    day_close = datetime.combine(start.date(), time(CLOSE_HOUR), tzinfo=timezone.utc)
    if start.hour < OPEN_HOUR or end > day_close:
        raise ApiError("OUTSIDE_OPERATING_HOURS")
    return carrier_id.strip(), start, end


# ---------------- queries ----------------

def _overlapping(db: Session, start: datetime, end: datetime, exclude_ids=()):
    stmt = (
        select(Appointment)
        .where(
            Appointment.status == "BOOKED",
            Appointment.start < end,   # half-open [start, end)
            Appointment.end > start,
        )
        .order_by(Appointment.door)
    )
    if exclude_ids:
        stmt = stmt.where(Appointment.appointment_id.notin_(list(exclude_ids)))
    return list(db.execute(stmt).scalars().all())


def _carrier_slots_used(db: Session, carrier_id: str, day: date, exclude_ids=()) -> int:
    day_start = datetime.combine(day, time.min, tzinfo=timezone.utc)
    stmt = (
        select(func.coalesce(func.sum(Appointment.slots), 0))
        .where(
            Appointment.status == "BOOKED",
            Appointment.carrier_id == carrier_id,
            Appointment.start >= day_start,
            Appointment.start < day_start + timedelta(days=1),
        )
    )
    if exclude_ids:
        stmt = stmt.where(Appointment.appointment_id.notin_(list(exclude_ids)))
    return int(db.execute(stmt).scalar_one() or 0)


def lowest_free_door(db: Session, start, end, exclude_ids=()) -> int | None:
    busy = {a.door for a in _overlapping(db, start, end, exclude_ids)}
    for door in (1, 2):
        if door not in busy:
            return door
    return None


# ---------------- operations ----------------

def create_appointment(db: Session, carrier_id, start_raw, slots, reference=None) -> Appointment:
    carrier, start, end = validate_booking_fields(carrier_id, start_raw, slots)
    if reference is not None and not isinstance(reference, str):
        raise ApiError("INVALID_REQUEST")
    reference = reference.strip() if isinstance(reference, str) and reference.strip() else None
    try:
        with _serialized(db):
            _lock_day(db, start.date())
            if _carrier_slots_used(db, carrier, start.date()) + slots > MAX_SLOTS:
                raise ApiError("CARRIER_LIMIT_EXCEEDED")
            door = lowest_free_door(db, start, end)
            if door is None:
                raise ApiError("NO_DOOR_FREE")
            appt = Appointment(
                appointment_id=str(uuid.uuid4()),
                carrier_id=carrier,
                reference=reference,
                start=start,
                end=end,
                slots=slots,
                door=door,
                status="BOOKED",
                created_at=normalize(clock.now()),
            )
            db.add(appt)
            db.commit()
            db.refresh(appt)
            return appt
    except ApiError:
        db.rollback()
        raise


def cancel_appointment(db: Session, appointment_id: str) -> Appointment:
    try:
        with _serialized(db):
            probe = db.get(Appointment, appointment_id)
            if probe is None:
                raise ApiError("NOT_FOUND")
            _lock_day(db, normalize(probe.start).date())
            appt = db.execute(
                select(Appointment).where(Appointment.appointment_id == appointment_id).with_for_update()
            ).scalar_one_or_none()
            if appt is None:
                raise ApiError("NOT_FOUND")
            if appt.status == "CANCELLED":
                raise ApiError("ALREADY_CANCELLED")
            # Equality allowed: cancel exactly 2h before start succeeds.
            if clock.now() > normalize(appt.start) - timedelta(hours=2):
                raise ApiError("CANCEL_CUTOFF_PASSED")
            appt.status = "CANCELLED"
            db.commit()
            db.refresh(appt)
            return appt
    except ApiError:
        db.rollback()
        raise


def get_appointment(db: Session, appointment_id: str) -> Appointment:
    appt = db.get(Appointment, appointment_id)
    if appt is None:
        raise ApiError("NOT_FOUND")
    return appt


def list_appointments(db: Session, day: date | None, carrier_id: str | None, status: str | None):
    stmt = select(Appointment)
    if day is not None:
        day_start = datetime.combine(day, time.min, tzinfo=timezone.utc)
        stmt = stmt.where(
            Appointment.start >= day_start, Appointment.start < day_start + timedelta(days=1)
        )
    if carrier_id:
        stmt = stmt.where(Appointment.carrier_id == carrier_id)
    if status:
        stmt = stmt.where(Appointment.status == status)
    stmt = stmt.order_by(Appointment.start, Appointment.door.nullslast(), Appointment.appointment_id)
    return list(db.execute(stmt).scalars().all())
