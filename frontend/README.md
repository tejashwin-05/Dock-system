# Dock Board — frontend

Single-page app for warehouse supervisors to manage dock-door appointments:
a door-by-hour board (2 doors, 06:00–22:00 **UTC**, 1-hour slots), an
appointments table with filters, a booking form, a cancel flow, and a
Planning Assistant (preview-then-confirm). Built with React 18 + TypeScript +
Vite, Redux Toolkit / RTK Query, React Router and plain CSS (light/dark
themes). **All times are UTC** — they are displayed and labelled "UTC"
everywhere and never converted to browser local time.

## Quick start — mock mode (no backend needed)

The app ships with an MSW (Mock Service Worker) API that implements the full
backend contract in memory: 2 doors with lowest-free-door-first allocation,
1–3 slots, 06:00–22:00 operating hours, max 6 slots per carrier per UTC day,
the 2-hour cancellation cutoff, and the same success/error envelopes and
error codes as the real API. It also seeds a few bookings around today so the
board is not empty, and implements the assistant endpoints with a simple
natural-language planner (e.g. “Move all AgroFresh bookings on Monday one
hour later” → Cancel + Book actions, each marked valid/blocked).

```bash
npm install
cp .env.example .env   # VITE_USE_MOCK=true is already set there
npm run dev            # http://localhost:5173
```

To run the production build locally in mock mode:

```bash
VITE_USE_MOCK=true npm run build
npm run preview
```

## Running against the real backend

```bash
# .env
VITE_API_BASE=http://localhost:8080/api/v1
VITE_USE_MOCK=false

npm install
npm run dev
```

`VITE_API_BASE` defaults to `http://localhost:8080/api/v1` if unset. The RTK
Query layer (`src/services/api.ts`) uses a `fetchBaseQuery` wrapper that
unwraps the `{ data, statusCode, message }` success envelope and normalises
the `{ statusCode, message }` error envelope into a typed `ApiError`, so
components only ever see typed payloads.

## Docker

```bash
docker compose up --build        # http://localhost:3000
# Mock mode inside the container:
VITE_USE_MOCK=true docker compose up --build
```

The image builds with Vite (build args `VITE_API_BASE`, `VITE_USE_MOCK`) and
serves the static bundle with nginx on port 3000 (`frontend` service in
`docker-compose.yml`).

## Structure

```
src/
  services/api.ts          RTK Query createApi (envelope unwrap + error normalisation), shared types
  store/                   Redux store + typed hooks
  features/schedule/       BoardGrid (door columns, spanning blocks, /schedule counts)
  features/appointments/   BookingForm, AppointmentDrawer
  features/assistant/      AssistantPanel (plan → preview → confirm/reject → history)
  components/              DateNav, ConfirmDialog, Toast
  pages/                   BoardPage (/), AppointmentsPage (/appointments), AssistantPage (/assistant)
  mock/                    MSW browser worker, handlers, in-memory db with seed data
  utils/                   UTC date helpers, error-code → friendly message mapping, carrier colours
```

State notes: RTK Query tags (`Schedule`, `Appointment`, `AssistantPlan`) are
invalidated on create/cancel/execute, so the board and the appointments list
refresh without a reload. The client mirrors booking rules only for simple
form validation (e.g. disabling slot options that would end after 22:00);
the server is always the source of truth and its mapped error message is
shown next to the form. The Cancel button is never hidden based on browser
time — the server response decides.

## Scripts

```bash
npm run dev       # dev server
npm run build     # type-check + production build
npm run preview   # preview the production build
```
