import { http, HttpResponse } from "msw";
import type { Appointment, AssistantAction, AssistantPlan } from "../services/api";
import { db, nextId } from "./db";
import { addDays, addHoursISO, isoFromDateHour, todayUTC } from "../utils/dates";

const API = (import.meta.env.VITE_API_BASE ?? "http://localhost:8080/api/v1").replace(/\/$/, "");

function ok<T>(data: T, status = 200) {
  return HttpResponse.json({ data, statusCode: status, message: "SUCCESS" }, { status });
}
function fail(code: string, status: number) {
  return HttpResponse.json({ statusCode: status, message: code }, { status });
}
function overlap(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() && new Date(bStart).getTime() < new Date(aEnd).getTime();
}
function dateOf(iso: string) { return iso.slice(0, 10); }

type LogicResult = { appointment: Appointment } | { code: string; status: number };

export function createBooking(
  body: { carrier_id?: unknown; start?: unknown; slots?: unknown; reference?: unknown },
  opts: { excluding?: Set<string>; ignorePast?: boolean } = {},
): LogicResult {
  const carrier_id = typeof body.carrier_id === "string" ? body.carrier_id.trim() : "";
  if (!carrier_id || typeof body.start !== "string" || !body.start) return { code: "INVALID_REQUEST", status: 400 };
  const startMs = new Date(body.start).getTime();
  if (Number.isNaN(startMs)) return { code: "INVALID_TIMESTAMP", status: 400 };
  const d = new Date(startMs);
  if (d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0) return { code: "INVALID_START", status: 422 };
  const slots = body.slots;
  if (typeof slots !== "number" || !Number.isInteger(slots) || slots < 1 || slots > 3) return { code: "INVALID_SLOTS", status: 422 };
  const endMs = startMs + slots * 3600_000;
  const end = new Date(endMs).toISOString();
  if (d.getUTCHours() < 6 || new Date(endMs).getUTCHours() > 22 || (new Date(endMs).getUTCHours() === 22 && new Date(endMs).getUTCMinutes() > 0) || dateOf(body.start) !== dateOf(end) && !(new Date(endMs).getUTCHours() === 0)) {
    // end at exactly 22:00 same day is allowed; anything beyond is not
    if (!(d.getUTCHours() >= 6 && endMs <= new Date(`${dateOf(body.start)}T22:00:00.000Z`).getTime())) {
      return { code: "OUTSIDE_OPERATING_HOURS", status: 422 };
    }
  }
  if (!opts.ignorePast && startMs < Date.now()) return { code: "START_IN_PAST", status: 422 };

  const active = db.appointments.filter((a) => a.status === "BOOKED" && !opts.excluding?.has(a.appointment_id));
  const startStr = body.start as string;
  const daySlots = active
    .filter((a) => a.carrier_id.toLowerCase() === carrier_id.toLowerCase() && dateOf(a.start) === dateOf(startStr))
    .reduce((s, a) => s + a.slots, 0);
  if (daySlots + slots > 6) return { code: "CARRIER_LIMIT_EXCEEDED", status: 409 };

  let door: 1 | 2 | null = null;
  for (const cand of [1, 2] as const) {
    const clash = active.some((a) => a.door === cand && overlap(body.start as string, end, a.start, a.end));
    if (!clash) { door = cand; break; }
  }
  if (!door) return { code: "NO_DOOR_FREE", status: 409 };

  return {
    appointment: {
      appointment_id: nextId("appt"),
      carrier_id,
      reference: typeof body.reference === "string" && body.reference.trim() ? body.reference.trim() : null,
      start: body.start,
      end,
      slots,
      door,
      status: "BOOKED",
      created_at: new Date().toISOString(),
    },
  };
}

function cancelBooking(id: string): { appointment: Appointment } | { code: string; status: number } {
  const appt = db.appointments.find((a) => a.appointment_id === id);
  if (!appt) return { code: "NOT_FOUND", status: 404 };
  if (appt.status === "CANCELLED") return { code: "ALREADY_CANCELLED", status: 409 };
  if (Date.now() > new Date(appt.start).getTime() - 2 * 3600_000) return { code: "CANCEL_CUTOFF_PASSED", status: 409 };
  appt.status = "CANCELLED";
  return { appointment: appt };
}

const WEEKDAYS: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, fri: 5, sat: 6 };

function buildPlan(prompt: string): AssistantPlan {
  const actions: AssistantAction[] = [];
  const lower = prompt.toLowerCase();
  const shift = /earlier|before/.test(lower) ? -1 : 1; // default +1h ("later")
  let targetDate = todayUTC();
  const wdMatch = Object.keys(WEEKDAYS).find((k) => new RegExp(`\\b${k}\\b`).test(lower));
  if (wdMatch) {
    const want = WEEKDAYS[wdMatch];
    for (let i = 0; i < 7; i++) {
      const cand = addDays(todayUTC(), i);
      if (new Date(`${cand}T00:00:00.000Z`).getUTCDay() === want) { targetDate = cand; break; }
    }
  } else if (/\btomorrow\b/.test(lower)) targetDate = addDays(todayUTC(), 1);

  const carriers = [...new Set(db.appointments.map((a) => a.carrier_id))];
  const named = carriers.filter((c) => lower.includes(c.toLowerCase()));
  const isCancelOnly = /\bcancel\b/.test(lower) && !/move|later|earlier|shift|reschedul/.test(lower);

  const targets = db.appointments.filter(
    (a) => a.status === "BOOKED" && dateOf(a.start) === targetDate && (named.length === 0 || named.some((c) => c.toLowerCase() === a.carrier_id.toLowerCase())),
  );

  const excluding = new Set(targets.map((a) => a.appointment_id));
  for (const a of targets) {
    actions.push({ type: "CANCEL", appointment_id: a.appointment_id, carrier_id: a.carrier_id, start: a.start, end: a.end, slots: a.slots, reference: a.reference, door: a.door, valid: Date.now() <= new Date(a.start).getTime() - 2 * 3600_000, reason: Date.now() > new Date(a.start).getTime() - 2 * 3600_000 ? "CANCEL_CUTOFF_PASSED" : undefined });
    if (!isCancelOnly) {
      const newStart = addHoursISO(a.start, shift);
      const probe = createBooking({ carrier_id: a.carrier_id, start: newStart, slots: a.slots, reference: a.reference }, { excluding });
      if ("appointment" in probe) {
        actions.push({ type: "BOOK", carrier_id: a.carrier_id, start: probe.appointment.start, end: probe.appointment.end, slots: a.slots, reference: a.reference, door: probe.appointment.door, valid: true });
      } else {
        actions.push({ type: "BOOK", carrier_id: a.carrier_id, start: newStart, slots: a.slots, reference: a.reference, valid: false, reason: probe.code });
      }
    }
  }
  if (actions.length === 0) {
    actions.push({ type: "BOOK", carrier_id: named[0] ?? "Unknown", start: isoFromDateHour(targetDate, 9), slots: 1, valid: false, reason: "No matching bookings found for that prompt." });
  }
  return { plan_id: nextId("plan"), prompt, status: "PROPOSED", actions, created_at: new Date().toISOString() };
}

export const handlers = [
  http.get(`${API}/schedule`, ({ request }) => {
    const date = new URL(request.url).searchParams.get("date") ?? todayUTC();
    const data = Array.from({ length: 16 }, (_, i) => {
      const hour = 6 + i;
      const start = isoFromDateHour(date, hour);
      const end = addHoursISO(start, 1);
      const booked = db.appointments.filter((a) => a.status === "BOOKED" && overlap(start, end, a.start, a.end)).length;
      return { start, end, booked, free: 2 - booked };
    });
    return ok(data);
  }),

  http.get(`${API}/appointments`, ({ request }) => {
    const p = new URL(request.url).searchParams;
    const date = p.get("date");
    const carrier = p.get("carrier_id")?.toLowerCase();
    const status = p.get("status");
    const data = db.appointments
      .filter((a) => (!date || dateOf(a.start) === date) && (!carrier || a.carrier_id.toLowerCase().includes(carrier)) && (!status || a.status === status))
      .sort((x, y) => x.start.localeCompare(y.start) || (x.door ?? 99) - (y.door ?? 99));
    return ok(data);
  }),

  http.get(`${API}/appointments/:id`, ({ params }) => {
    const appt = db.appointments.find((a) => a.appointment_id === params.id);
    return appt ? ok(appt) : fail("NOT_FOUND", 404);
  }),

  http.post(`${API}/appointments`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = createBooking(body);
    if ("code" in result) return fail(result.code, result.status);
    db.appointments.push(result.appointment);
    return ok(result.appointment, 201);
  }),

  http.post(`${API}/appointments/:id/cancel`, ({ params }) => {
    const result = cancelBooking(String(params.id));
    if ("code" in result) return fail(result.code, result.status);
    return ok(result.appointment);
  }),

  http.post(`${API}/assistant/plan`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as { prompt?: string };
    if (!body.prompt?.trim()) return fail("INVALID_REQUEST", 400);
    const plan = buildPlan(body.prompt.trim());
    db.plans.unshift(plan);
    return ok(plan, 201);
  }),

  http.post(`${API}/assistant/execute`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as { plan_id?: string };
    const plan = db.plans.find((p) => p.plan_id === body.plan_id);
    if (!plan) return fail("NOT_FOUND", 404);
    const results: AssistantPlan["results"] = [];
    let anyFailed = false;
    // Books are applied after cancels, so planned cancels have freed their doors.
    const ordered = [...plan.actions.filter((a) => a.type === "CANCEL"), ...plan.actions.filter((a) => a.type !== "CANCEL")];
    for (const action of ordered) {
      if (!action.valid) {
        anyFailed = true;
        results?.push({ type: action.type, appointment_id: action.appointment_id, carrier_id: action.carrier_id, start: action.start, status: "BLOCKED", reason: action.reason ?? "Blocked" });
        continue;
      }
      if (action.type === "CANCEL" && action.appointment_id) {
        const r = cancelBooking(action.appointment_id);
        if ("code" in r) { anyFailed = true; results?.push({ type: action.type, appointment_id: action.appointment_id, carrier_id: action.carrier_id, start: action.start, status: "FAILED", reason: r.code }); }
        else results?.push({ type: action.type, appointment_id: action.appointment_id, carrier_id: action.carrier_id, start: action.start, status: "OK" });
      } else {
        const r = createBooking({ carrier_id: action.carrier_id, start: action.start, slots: action.slots, reference: action.reference }, { excluding: new Set() });
        if ("code" in r) { anyFailed = true; results?.push({ type: action.type, carrier_id: action.carrier_id, start: action.start, status: "FAILED", reason: r.code }); }
        else { db.appointments.push(r.appointment); results?.push({ type: action.type, appointment_id: r.appointment.appointment_id, carrier_id: action.carrier_id, start: action.start, status: "OK" }); }
      }
    }
    plan.results = results;
    plan.status = anyFailed && results?.every((r) => r.status !== "OK") ? "FAILED" : anyFailed ? "FAILED" : "EXECUTED";
    if (results?.some((r) => r.status === "OK") && anyFailed) plan.status = "FAILED";
    return ok({ plan_id: plan.plan_id, status: plan.status, results });
  }),

  http.post(`${API}/assistant/reject`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as { plan_id?: string };
    const plan = db.plans.find((p) => p.plan_id === body.plan_id);
    if (!plan) return fail("NOT_FOUND", 404);
    plan.status = "REJECTED";
    return ok(plan);
  }),

  http.get(`${API}/assistant/plans`, () => ok(db.plans)),
];
