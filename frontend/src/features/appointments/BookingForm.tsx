import { useEffect, useMemo, useRef, useState } from "react";
import { useCreateAppointmentMutation } from "../../services/api";
import { CLOSE_HOUR, START_HOURS, dateLabelUTC, hourLabel, isoFromDateHour, timeUTC } from "../../utils/dates";
import { friendlyError } from "../../utils/errors";
import { useToast } from "../../components/Toast";

interface Props {
  initialDate: string;
  initialHour?: number;
  onClose: () => void;
  onBooked?: () => void;
}

export function BookingForm({ initialDate, initialHour = 9, onClose, onBooked }: Props) {
  const [carrier, setCarrier] = useState("");
  const [date, setDate] = useState(initialDate);
  const [hour, setHour] = useState(initialHour);
  const [slots, setSlots] = useState(1);
  const [reference, setReference] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const carrierRef = useRef<HTMLInputElement>(null);
  const [createAppointment, { isLoading: pending }] = useCreateAppointmentMutation();
  const toast = useToast();

  useEffect(() => { carrierRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const summary = useMemo(() => {
    const endHour = hour + slots;
    return `${dateLabelUTC(date)}, ${hourLabel(hour)}–${hourLabel(endHour % 24)} UTC, ${slots} slot${slots > 1 ? "s" : ""}`;
  }, [date, hour, slots]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (!carrier.trim()) { setFieldError("Carrier is required."); carrierRef.current?.focus(); return; }
    if (hour + slots > CLOSE_HOUR) { setFieldError("That window would end after 22:00 UTC."); return; }
    setFieldError(null);
    try {
      const appt = await createAppointment({
        carrier_id: carrier.trim(),
        start: isoFromDateHour(date, hour),
        slots,
        reference: reference.trim() || null,
      }).unwrap();
      toast("success", `Booked ${appt.carrier_id} on Door ${appt.door} (${timeUTC(appt.start)}–${timeUTC(appt.end)} UTC).`);
      onBooked?.();
      onClose();
    } catch (err) {
      const msg = friendlyError(err);
      setServerError(msg);
      toast("error", msg);
    }
  }

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <div className="dialog-head">
          <h2 id="booking-title">New booking</h2>
          <button type="button" className="icon-btn" aria-label="Close booking form" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>Carrier ID *</span>
            <input ref={carrierRef} value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="e.g. AgroFresh" aria-invalid={!!fieldError} aria-describedby={fieldError ? "carrier-error" : undefined} autoComplete="off" />
          </label>
          {fieldError && <p id="carrier-error" className="field-error" role="alert">{fieldError}</p>}

          <div className="field-row">
            <label className="field">
              <span>Date (UTC)</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label className="field">
              <span>Start hour (UTC)</span>
              <select value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="Start hour (UTC)">
                {START_HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </label>
          </div>

          <fieldset className="field">
            <legend>Slots</legend>
            <div className="segmented" role="radiogroup" aria-label="Number of slots">
              {[1, 2, 3].map((s) => {
                const disabled = hour + s > CLOSE_HOUR;
                return (
                  <button key={s} type="button" role="radio" aria-checked={slots === s} disabled={disabled}
                    className={`seg-btn${slots === s ? " seg-active" : ""}`} onClick={() => setSlots(s)}
                    title={disabled ? "Would end after 22:00 UTC" : undefined}>{s}</button>
                );
              })}
            </div>
            <span className="hint">1–3 consecutive hours, ending by 22:00 UTC.</span>
          </fieldset>

          <label className="field">
            <span>Reference <span className="muted">(optional)</span></span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. AF-1004" autoComplete="off" />
          </label>

          <p className="summary" aria-live="polite">{summary}</p>
          {serverError && <p className="alert alert-error" role="alert">{serverError}</p>}

          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Booking…" : "Book door"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
