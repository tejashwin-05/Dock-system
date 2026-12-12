"""Single clock abstraction.

All business logic reads 'now' through here, never datetime.now() directly,
so tests can pin time via POST /_test/clock. A naive timestamp is treated
as UTC (documented in DECISIONS.md).
"""
from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock


class Clock:
    def __init__(self) -> None:
        self._lock = Lock()
        self._fixed: datetime | None = None

    def now(self) -> datetime:
        with self._lock:
            fixed = self._fixed
        return fixed if fixed is not None else datetime.now(timezone.utc)

    def set(self, value: datetime) -> None:
        with self._lock:
            self._fixed = normalize(value)

    def reset(self) -> None:
        with self._lock:
            self._fixed = None


def normalize(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


clock = Clock()
