# AI_LOG.md — how AI assistance was used

## What the AI produced
- The React frontend (`frontend/`): board, appointments table, booking form,
  cancel flow, planning-assistant UI, MSW mock API, RTK Query envelope handling.
- The FastAPI backend (`backend/`): models, booking engine with per-day
  `SELECT … FOR UPDATE` locking, schedule computation, assistant service,
  Docker/compose wiring, and the pytest suite (rule categories 1–5).

## Suggestions accepted
- Per-UTC-day lock row (`booking_day_locks`) to serialize quota+availability+
  insert atomically — originally suggested in the brief; implemented as a
  nested-transaction "insert if absent, then lock" so concurrent first
  bookings for a day cannot race on lock creation.
- Half-open interval overlap (`existing.start < new_end AND existing.end >
  new_start`) for both door checks and schedule counting.
- Manual JSON parsing in routes so every error matches the contract envelope
  instead of FastAPI's default validation shape.
- A process-lock fallback for SQLite, since row locks don't exist there.

## Suggestions rejected / changed after testing
- The first test run failed because Starlette's TestClient no longer runs
  startup events without a context manager; fixed the fixture rather than
  creating tables eagerly at import time.
- An early concurrency-test helper had a Python scoping bug (tuple assignment
  referencing `results` in its own comprehension); rewritten plainly.
- Assistant execution originally implied "validate replacements first, then
  cancel" could be made fully atomic; it cannot across separate day-lock
  transactions without a larger redesign, so execution cancels-then-books
  (each re-validated under lock) and reports failures per action in
  DECISIONS.md instead of claiming atomic moves.

## Disagreements with the brief's examples
- None on business rules. Where the brief was silent (exact 2h equality,
  booking at exactly "now", naive timestamps), the chosen policy is recorded
  in DECISIONS.md.

## Verification
- `python -m pytest` in `backend/`: 30 tests covering validation, door
  allocation, carrier limits, cancellation, listing/schedule, assistant
  flows, and threaded concurrency races (last-door and same-carrier quota).
- Live HTTP smoke test against uvicorn (reset → clock → book → schedule →
  healthz). Docker daemon was unavailable on the dev machine, so
  `docker compose up` was validated with `docker compose config` only;
  a clean-machine `docker compose up --build` is still worth one run
  before submission.
