"""Concurrency: parallel booking attempts must never over-allocate.

These drive the service layer directly with one session per thread
(SQLite here; the same _lock_day transaction protects MySQL, where the
per-day SELECT ... FOR UPDATE row lock does the serializing).
"""
import threading

from sqlalchemy.orm import Session

from app.core.clock import clock
from app.core.exceptions import ApiError
from app.db.database import SessionLocal
from app.services.booking import create_appointment, list_appointments
from tests.conftest import DAY


def _attempt(results, carrier, start, slots=1):
    db: Session = SessionLocal()
    try:
        appt = create_appointment(db, carrier, start, slots)
        results.append(("OK", appt.door))
    except ApiError as exc:
        results.append((exc.code, None))
    finally:
        db.close()


def _run(jobs):
    results = []
    threads = [threading.Thread(target=_attempt, args=(results, *job)) for job in jobs]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert not any(t.is_alive() for t in threads), "deadlock: a booking thread never finished"
    return results


def setup_function():
    clock.set(__import__("datetime").datetime(2026, 12, 12, 9, 0, tzinfo=__import__("datetime").timezone.utc))


def test_last_door_race_exactly_two_of_eight_succeed(client):
    # Occupy nothing; 8 carriers race for the same hour on 2 doors.
    jobs = [(f"CARRIER_{i}", f"{DAY}T10:00:00Z") for i in range(8)]
    results = _run(jobs)
    assert [r for r, _ in results].count("OK") == 2
    assert [r for r, _ in results].count("NO_DOOR_FREE") == 6
    assert sorted(d for s, d in results if s == "OK") == [1, 2]


def test_same_carrier_parallel_quota_never_exceeded(client):
    jobs = [("AGRO_FRESH", f"{DAY}T{h:02d}:00:00Z") for h in (6, 7, 8, 9, 10, 11, 12, 13)]
    results = _run(jobs)
    db: Session = SessionLocal()
    try:
        booked = [a for a in list_appointments(db, None, "AGRO_FRESH", "BOOKED")
                  if a.start.date().isoformat() == DAY]
        assert sum(a.slots for a in booked) <= 6
        assert sum(a.slots for a in booked) == [s for s, _ in results].count("OK")
        # no two active appointments share a door+interval
        for a in booked:
            for b in booked:
                if a.appointment_id < b.appointment_id and a.door == b.door:
                    assert not (a.start < b.end and b.start < a.end)
    finally:
        db.close()


def test_parallel_multihour_race(client):
    jobs = [(f"C{i}", f"{DAY}T10:00:00Z", 3) for i in range(6)]
    results = _run(jobs)
    assert [r for r, _ in results].count("OK") == 2
    assert sorted(d for s, d in results if s == "OK") == [1, 2]
