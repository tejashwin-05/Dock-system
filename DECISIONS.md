# DECISIONS.md — unspecified points and the policies chosen

## Time and timezone
- **All business times are UTC.** Incoming ISO-8601 timestamps are normalized
  to UTC (offsets like `+05:30` are converted). A timestamp with **no offset
  is treated as UTC** rather than rejected.
- Operating hours (06:00–22:00) and the carrier quota day are both evaluated
  on the **UTC calendar**, quota keyed by the appointment's UTC start date.
- Timestamps are returned as `...Z` strings.

## Booking validation
- Validation order: malformed body / missing carrier / unparseable timestamp
  → `400` (`INVALID_REQUEST` / `INVALID_TIMESTAMP`); then `slots` not an
  integer 1–3 → `422 INVALID_SLOTS`; non-hour-aligned start → `422
  INVALID_START`; start in the past → `422 START_IN_PAST`; outside
  06:00–22:00 (end after 22:00) → `422 OUTSIDE_OPERATING_HOURS`.
- **A booking starting exactly at "now" is rejected** (`START_IN_PAST`):
  bookings must be strictly in the future.
- Inside the day-lock transaction, carrier quota is checked before door
  availability, so a request violating both returns
  `409 CARRIER_LIMIT_EXCEEDED` (not `NO_DOOR_FREE`).
- `carrier_id` is matched exactly (after trimming surrounding whitespace);
  the limit counts **slots**, and a booking that would exceed 6 is rejected
  whole, never partially accepted.
- `reference` is optional; blank strings are stored as `null`.

## Cancellation
- **Exactly 2 hours before start is allowed** (`now <= start − 2h`).
- Cancelling an already-cancelled appointment → `409 ALREADY_CANCELLED`.
- Cancelling a nonexistent appointment → `404 NOT_FOUND`.
- Cancelled appointments are kept (with their door recorded for history) but
  consume no door capacity and no carrier quota.

## Concurrency
- Mutations (book/cancel, and each assistant action) run in a transaction
  holding a `SELECT … FOR UPDATE` lock on that UTC day's row in
  `booking_day_locks`, making quota check + availability check + insert
  atomic. The lock row is created with a nested-transaction insert that
  tolerates the "already exists" race.
- SQLite (local dev/tests) has no row locks, so a process-wide lock
  serializes mutations instead. This fallback is only correct for a
  single-process deployment; production runs MySQL via docker-compose.
- The test clock is in-process state: the service is run as a single
  uvicorn worker (see Dockerfile). Multi-worker deployments would need the
  clock persisted in the database.

## API details
- Success: `{data, statusCode, message: "SUCCESS"}`; errors:
  `{statusCode, message: "<CODE>"}` — including for malformed requests,
  handled by parsing request JSON manually instead of relying on FastAPI's
  default validation envelope.
- `POST /_test/reset` and `POST /_test/clock` return bare `204` per contract.
  Reset clears appointments, day locks and assistant plans, and unsets the
  test clock.
- Invalid `status` filter or invalid/missing `date` on `/schedule` → `400`.
- Door allocation is lowest-numbered first; the same door is kept for the
  whole appointment; intervals are half-open `[start, end)`, so back-to-back
  appointments on one door are allowed.

## Planning assistant
- The provider is a deterministic mock (no API key): it extracts a carrier
  name, a weekday/"tomorrow"/today, and an hour shift from the prompt, then
  proposes cancel+book pairs. Each proposed book is validated against the
  state **excluding the appointments the same plan cancels** (plus earlier
  proposed books), and marked Blocked with a reason when invalid.
- Execution applies cancellations first, then books, each through the
  normal booking service under the day lock, and reports per-action
  OK/BLOCKED/FAILED results. Because a race could intervene between
  preview and execution, a failed re-book after a successful cancel is
  reported as FAILED rather than hidden — plans are advisory diffs, the
  booking service remains the source of truth.
- Plans are persisted in `ai_action_logs` (PROPOSED/EXECUTED/FAILED/REJECTED)
  for the history view.
