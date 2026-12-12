export const ERROR_MESSAGES: Record<string, string> = {
  NO_DOOR_FREE: "No dock door is free for that whole time window.",
  CARRIER_LIMIT_EXCEEDED: "This carrier would exceed 6 slots for that UTC day.",
  CANCEL_CUTOFF_PASSED:
    "Too late to cancel: appointments can only be cancelled up to 2 hours before start.",
  ALREADY_CANCELLED: "This appointment is already cancelled.",
  ALREADY_EXECUTED: "This plan has already been executed or rejected.",
  NOT_FOUND: "Appointment not found.",
  INVALID_SLOTS: "Slots must be 1, 2 or 3.",
  INVALID_START: "That start time is not valid.",
  OUTSIDE_OPERATING_HOURS: "Bookings must be within operating hours, 06:00–22:00 UTC.",
  START_IN_PAST: "That start time is in the past (UTC).",
  INVALID_REQUEST: "Check the form and try again.",
  INVALID_TIMESTAMP: "Check the form and try again.",
};

export function errorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const e = error as Record<string, unknown>;
  const data = e.data as Record<string, unknown> | undefined;
  const message =
    (typeof data?.message === "string" && data.message) ||
    (typeof e.message === "string" && e.message) ||
    (typeof data?.code === "string" && data.code) ||
    null;
  return message;
}

export function friendlyError(error: unknown): string {
  const code = errorCode(error);
  if (!code) return "Something went wrong. Check the form and try again.";
  return ERROR_MESSAGES[code] ?? code;
}
