export const OPEN_HOUR = 6;
export const CLOSE_HOUR = 22;
export const HOURS = Array.from({ length: 16 }, (_, i) => OPEN_HOUR + i); // 6..21 start hours
export const START_HOURS = Array.from({ length: 16 }, (_, i) => OPEN_HOUR + i);

export function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function hourLabel(hour: number): string {
  return `${pad2(hour)}:00`;
}

export function isoFromDateHour(dateStr: string, hour: number): string {
  return `${dateStr}T${pad2(hour)}:00:00.000Z`;
}

export function addHoursISO(iso: string, hours: number): string {
  const d = new Date(iso);
  d.setUTCHours(d.getUTCHours() + hours);
  return d.toISOString();
}

export function timeUTC(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16) || "—";
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function dateLabelUTC(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(d);
  const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }).format(d);
  return `${weekday} ${day}`;
}

export function formatDateTimeUTC(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toISOString().slice(0, 10);
  return `${dateLabelUTC(date)} ${timeUTC(iso)} UTC`;
}

export function nowClockUTC(): string {
  const d = new Date();
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`;
}
