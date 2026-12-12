"""Planning assistant with a deterministic mock provider (no API key needed).

The provider turns a prompt into *structured proposed actions only* —
nothing is executed here. Execution goes back through services.booking
(cancel + create), so every executed action is re-validated under the
normal day-lock transaction. Moves are cancel+book pairs; books are only
marked valid after checking availability/quota excluding the appointments
the same plan cancels.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.clock import clock, normalize
from app.core.exceptions import ApiError
from app.models.appointment import AiActionLog, Appointment
from app.schemas.appointment import fmt
from app.services.booking import (
    MAX_SLOTS, cancel_appointment, create_appointment, lowest_free_door,
    _carrier_slots_used,
)
from app.core.clock import clock as _clock

WEEKDAYS = {
    "sunday": 6, "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
    "friday": 4, "saturday": 5, "sun": 6, "mon": 0, "tue": 1, "tues": 1,
    "wed": 2, "thu": 3, "thur": 3, "fri": 4, "sat": 5,
}


def _target_date(prompt_lower: str):
    today = normalize(_clock.now()).date()
    for name, weekday in WEEKDAYS.items():
        if re.search(rf"\b{name}\b", prompt_lower):
            for offset in range(7):
                cand = today + timedelta(days=offset)
                if cand.weekday() == weekday:
                    return cand
            break
    if re.search(r"\btomorrow\b", prompt_lower):
        return today + timedelta(days=1)
    return today


def build_plan(db: Session, prompt: str) -> dict:
    lower = prompt.lower()
    shift = -1 if re.search(r"earlier|one hour before", lower) else 1
    cancel_only = bool(re.search(r"\bcancel\b", lower)) and not re.search(
        r"move|later|earlier|shift|reschedul", lower)
    carriers = list(db.execute(select(Appointment.carrier_id).distinct()).scalars().all())
    named = [c for c in carriers if c.lower() in lower]
    target = _target_date(lower)

    candidates = list(db.execute(
        select(Appointment).where(
            Appointment.status == "BOOKED",
            Appointment.start >= normalize(_clock.now()).replace(hour=0, minute=0, second=0, microsecond=0),
        )
    ).scalars().all())
    targets = [
        a for a in candidates
        if normalize(a.start).date() == target
        and (not named or a.carrier_id in named)
    ]
    targets.sort(key=lambda a: (normalize(a.start), a.door or 99))

    excluding = {a.appointment_id for a in targets}
    actions: list[dict] = []
    proposed_books: list[Appointment] = []
    for a in targets:
        start = normalize(a.start)
        cutoff_ok = _clock.now() <= start - timedelta(hours=2)
        actions.append({
            "type": "CANCEL", "appointment_id": a.appointment_id,
            "carrier_id": a.carrier_id, "start": fmt(start), "end": fmt(normalize(a.end)),
            "slots": a.slots, "reference": a.reference, "door": a.door,
            "valid": cutoff_ok, **({} if cutoff_ok else {"reason": "CANCEL_CUTOFF_PASSED"}),
        })
        if cancel_only:
            continue
        new_start = start + timedelta(hours=shift)
        new_end = new_start + timedelta(hours=a.slots)
        reason = None
        from datetime import time as _time, timezone as _tz
        day_close = normalize(new_start).replace(hour=22, minute=0, second=0, microsecond=0)
        if new_start <= _clock.now():
            reason = "START_IN_PAST"
        elif new_start.hour < 6 or new_end > day_close or new_start.date() != start.date():
            reason = "OUTSIDE_OPERATING_HOURS"
        else:
            used = _carrier_slots_used(db, a.carrier_id, new_start.date(), excluding) + sum(
                p.slots for p in proposed_books
                if p.carrier_id == a.carrier_id and normalize(p.start).date() == new_start.date()
            )
            # Slots freed by this plan's cancels on the target day already
            # excluded; if the new day differs, quota there is checked as-is.
            if used + a.slots > MAX_SLOTS:
                reason = "CARRIER_LIMIT_EXCEEDED"
            else:
                door = lowest_free_door(db, new_start, new_end, excluding)
                # Doors taken by earlier proposed books in this plan:
                if door is not None:
                    for p in proposed_books:
                        if p.door == door and normalize(p.start) < new_end and normalize(p.end) > new_start:
                            door = lowest_free_door(
                                db, new_start, new_end, excluding | {p.appointment_id})
                            if door is None:
                                break
                if door is None:
                    reason = "NO_DOOR_FREE"
                else:
                    proposed_books.append(Appointment(
                        appointment_id="proposed", carrier_id=a.carrier_id,
                        start=new_start, end=new_end, slots=a.slots, door=door,
                        reference=a.reference, status="BOOKED", created_at=new_start))
                    actions.append({
                        "type": "BOOK", "carrier_id": a.carrier_id,
                        "start": fmt(new_start), "end": fmt(new_end),
                        "slots": a.slots, "reference": a.reference,
                        "door": door, "valid": True,
                    })
                    continue
        actions.append({
            "type": "BOOK", "carrier_id": a.carrier_id,
            "start": fmt(new_start), "end": fmt(new_end), "slots": a.slots,
            "reference": a.reference, "valid": False, "reason": reason or "NO_DOOR_FREE",
        })

    if not actions:
        actions.append({
            "type": "BOOK", "carrier_id": named[0] if named else "Unknown",
            "start": fmt(datetime.combine(target, time(9), tzinfo=timezone.utc)), "slots": 1,
            "valid": False, "reason": "No matching bookings found for that prompt.",
        })

    log = AiActionLog(
        plan_id=str(uuid.uuid4()), user_prompt=prompt,
        proposed_actions=actions, status="PROPOSED", created_at=clock.now(),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return plan_out(log)


def plan_out(log: AiActionLog) -> dict:
    return {
        "plan_id": log.plan_id, "prompt": log.user_prompt, "status": log.status,
        "actions": log.proposed_actions or [], "results": log.results,
        "created_at": fmt(log.created_at),
    }


def list_plans(db: Session) -> list[dict]:
    logs = list(db.execute(
        select(AiActionLog).order_by(AiActionLog.id.desc())
    ).scalars().all())
    return [plan_out(log) for log in logs]


def _get_log(db: Session, plan_id: str) -> AiActionLog:
    log = db.execute(select(AiActionLog).where(AiActionLog.plan_id == plan_id)).scalar_one_or_none()
    if log is None:
        raise ApiError("NOT_FOUND")
    return log


def execute_plan(db: Session, plan_id: str) -> dict:
    log = _get_log(db, plan_id)
    if log.status != "PROPOSED":
        # Re-executing would re-cancel (already cancelled) and duplicate books.
        raise ApiError("ALREADY_EXECUTED")
    actions = log.proposed_actions or []
    ordered = [a for a in actions if a["type"] == "CANCEL"] + [a for a in actions if a["type"] != "CANCEL"]
    results = []
    # NOTE: cancelling first means a failed re-book could lose the original.
    # The plan preview already validated the replacements against the
    # post-cancel state, and each book is re-validated under the day lock;
    # a race can still intervene, which is reported per-action as FAILED.
    for action in ordered:
        base = {
            "type": action["type"], "appointment_id": action.get("appointment_id"),
            "carrier_id": action.get("carrier_id"), "start": action.get("start"),
        }
        if not action.get("valid", False):
            results.append({**base, "status": "BLOCKED", "reason": action.get("reason", "Blocked")})
            continue
        try:
            if action["type"] == "CANCEL":
                cancel_appointment(db, action["appointment_id"])
            else:
                appt = create_appointment(
                    db, action["carrier_id"], action["start"], action["slots"],
                    action.get("reference"))
                base["appointment_id"] = appt.appointment_id
            results.append({**base, "status": "OK"})
        except ApiError as exc:
            results.append({**base, "status": "FAILED", "reason": exc.code})
    ok = sum(1 for r in results if r["status"] == "OK")
    log.status = "EXECUTED" if ok == len(results) else "FAILED"
    log.results = results
    db.commit()
    return {"plan_id": log.plan_id, "status": log.status, "results": results}


def reject_plan(db: Session, plan_id: str) -> dict:
    log = _get_log(db, plan_id)
    if log.status != "PROPOSED":
        raise ApiError("ALREADY_EXECUTED")
    log.status = "REJECTED"
    db.commit()
    db.refresh(log)
    return plan_out(log)
