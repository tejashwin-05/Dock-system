# Dock Board — dock-door appointment scheduler

FreshCart distribution centre booking system: **2 dock doors**, open
**06:00–22:00 UTC**, 1-hour slots, appointments of 1–3 consecutive slots,
max **6 slots per carrier per UTC day**, cancellation up to 2h before start.
All times are UTC everywhere.

Monorepo layout:

```
frontend/   React 18 + TypeScript + Vite + Redux Toolkit (RTK Query) supervisor board
backend/    FastAPI + SQLAlchemy + MySQL booking service (source of truth)
docker-compose.yml   mysql + backend + frontend
DECISIONS.md         policies for every unspecified edge case
AI_LOG.md            AI usage log
```

## Run everything (Docker)

```bash
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend: http://localhost:8080/api/v1/healthz

## Run the backend locally (no Docker)

```bash
cd backend
pip install -r requirements.txt
# defaults to SQLite ./dock.db; set DATABASE_URL for MySQL:
#   DATABASE_URL=mysql+pymysql://dock:dockpw@localhost:3306/dockdb
python -m uvicorn app.main:app --port 8080
python -m pytest          # 30 tests: rules, doors, quotas, cancellation, concurrency
```

## Run the frontend locally

```bash
cd frontend
npm install
npm run dev   # http://localhost:5173
```

- **Mock mode** (no backend): `frontend/.env` already has
  `VITE_USE_MOCK=true`, which runs the in-browser MSW mock implementing the
  same contract.
- **Real backend**: set `VITE_USE_MOCK=false` and
  `VITE_API_BASE=http://localhost:8080/api/v1`.

## API (contract.json)

Base `/api/v1`. Success envelope `{data, statusCode, message: "SUCCESS"}`,
error envelope `{statusCode, message: "<ERROR_CODE>"}`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/healthz` | health check |
| POST | `/appointments` | create (201) |
| GET | `/appointments?date=&carrier_id=&status=` | list, sorted by start then door |
| GET | `/appointments/{id}` | one appointment (404 if unknown) |
| POST | `/appointments/{id}/cancel` | cancel (never deletes) |
| GET | `/schedule?date=YYYY-MM-DD` | 16 hourly slots, booked+free=2 |
| POST | `/_test/reset` | clear all data (204) |
| POST | `/_test/clock` `{now}` | pin the test clock (204) |
| POST/GET | `/assistant/plan|execute|reject`, `/assistant/plans` | planning assistant (mock provider, no API key) |

Error codes: `NO_DOOR_FREE` / `CARRIER_LIMIT_EXCEEDED` /
`CANCEL_CUTOFF_PASSED` / `ALREADY_CANCELLED` → 409; `NOT_FOUND` → 404;
`INVALID_SLOTS` / `INVALID_START` / `OUTSIDE_OPERATING_HOURS` /
`START_IN_PAST` → 422; `INVALID_REQUEST` / `INVALID_TIMESTAMP` → 400.

## Concurrency design (the important part)

Booking is **check-then-insert**, which races: two requests can both observe
"Door 1 free" and both insert. Every mutation (book/cancel, and each
assistant action) therefore runs in a transaction that first takes a
`SELECT … FOR UPDATE` lock on that UTC day's row in `booking_day_locks`.
While one transaction holds the day lock, others for the same day wait;
on commit they re-read state, so the carrier-quota check, the door
availability check (half-open interval overlap `a.start < b.end AND
a.end > b.start`, lowest free door first) and the insert are atomic.
Cancelled appointments stay in the table but consume no door and no quota.
See `DECISIONS.md` for the locking protocol details and fallbacks
(single-process lock for SQLite dev/test).

## Data layout

- `appointments` — id, carrier, reference, start/end (UTC), slots, door,
  status (BOOKED/CANCELLED), created_at. Source of truth; schedule is
  derived from intervals, not counted from start times.
- `booking_day_locks` — one row per UTC date, the serialization point.
- `ai_action_logs` — assistant plans (prompt, JSON actions/results, status).

## Walkthrough video

TODO (max 3 minutes): record board booking → double-booking rejection →
carrier-limit rejection → cancellation cutoff → assistant plan/execute.
Link the video here before submission.
