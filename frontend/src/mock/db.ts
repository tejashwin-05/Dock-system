import type { Appointment, AssistantPlan } from "../services/api";
import { addDays, isoFromDateHour, todayUTC } from "../utils/dates";

let seq = 100;
export function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}_${seq}`;
}

function seed(
  dayOffset: number,
  hour: number,
  slots: number,
  door: 1 | 2,
  carrier_id: string,
  reference: string | null,
  status: Appointment["status"] = "BOOKED",
): Appointment {
  const date = addDays(todayUTC(), dayOffset);
  const start = isoFromDateHour(date, hour);
  const d = new Date(start);
  d.setUTCHours(d.getUTCHours() + slots);
  return {
    appointment_id: nextId("appt"),
    carrier_id,
    reference,
    start,
    end: d.toISOString(),
    slots,
    door,
    status,
    created_at: new Date().toISOString(),
  };
}

export const db: { appointments: Appointment[]; plans: AssistantPlan[] } = {
  appointments: [
    seed(0, 8, 2, 1, "AgroFresh", "AF-1001"),
    seed(0, 9, 1, 2, "BlueHaul", "BH-220"),
    seed(0, 11, 1, 1, "AgroFresh", "AF-1002"),
    seed(0, 14, 3, 2, "SwiftCartons", "SC-77"),
    seed(1, 7, 3, 2, "SwiftCartons", "SC-80"),
    seed(1, 10, 2, 1, "AgroFresh", "AF-1003"),
    seed(1, 13, 2, 1, "BlueHaul", "BH-221"),
    seed(-1, 10, 1, 2, "BlueHaul", "BH-219", "CANCELLED"),
  ],
  plans: [],
};
