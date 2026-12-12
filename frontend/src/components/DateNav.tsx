import { addDays, dateLabelUTC, todayUTC } from "../utils/dates";

interface Props { date: string; onChange: (date: string) => void }

export function DateNav({ date, onChange }: Props) {
  return (
    <div className="date-nav" role="group" aria-label="Choose date">
      <button type="button" className="btn btn-secondary" aria-label="Previous day" onClick={() => onChange(addDays(date, -1))}>‹</button>
      <label className="date-label">
        <span className="sr-only">Date (UTC)</span>
        <input type="date" value={date} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Date (UTC)" />
      </label>
      <button type="button" className="btn btn-secondary" aria-label="Next day" onClick={() => onChange(addDays(date, 1))}>›</button>
      <button type="button" className="btn btn-secondary" onClick={() => onChange(todayUTC())}>Today</button>
      <span className="date-pretty" aria-live="polite">{dateLabelUTC(date)} <span className="muted">UTC</span></span>
    </div>
  );
}
