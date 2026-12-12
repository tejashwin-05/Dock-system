import type { Appointment, ScheduleSlot } from "../../services/api";
import { HOURS, hourLabel, timeUTC } from "../../utils/dates";
import { carrierColor } from "../../utils/carrierColor";

interface Props {
  appointments: Appointment[];
  schedule: ScheduleSlot[];
  onEmptyCell: (hour: number) => void;
  onBlock: (id: string) => void;
}

function startHour(iso: string) { return new Date(iso).getUTCHours(); }

export function BoardGrid({ appointments, schedule, onEmptyCell, onBlock }: Props) {
  const byDoor = (door: 1 | 2) => appointments.filter((a) => a.door === door);
  const covered = (door: 1 | 2, hour: number) =>
    byDoor(door).some((a) => hour >= startHour(a.start) && hour < startHour(a.start) + a.slots);
  const schedAt = (hour: number) => schedule.find((s) => startHour(s.start) === hour);

  return (
    <>
      <div className="board" role="table" aria-label="Dock door schedule, all times in UTC">
        <div className="board-row board-head" role="row">
          <span role="columnheader">Time (UTC)</span>
          <span role="columnheader">Door 1</span>
          <span role="columnheader">Door 2</span>
          <span role="columnheader">Availability</span>
        </div>
        {HOURS.map((hour) => {
          const s = schedAt(hour);
          return (
            <div key={hour} className="board-row" role="row" style={{ ["--row-h" as string]: "1fr" }}>
              <span className="board-time" role="cell">{hourLabel(hour)}</span>
              {([1, 2] as const).map((door) => {
                const appt = byDoor(door).find((a) => startHour(a.start) === hour);
                const isCovered = covered(door, hour);
                if (appt) {
                  return (
                    <span key={door} role="cell" className="board-cell board-cell-blockwrap" style={{ gridRow: undefined }}>
                      <button
                        type="button"
                        className="block"
                        aria-label={`${appt.carrier_id}, ${timeUTC(appt.start)} to ${timeUTC(appt.end)} UTC, Door ${door}. View appointment.`}
                        style={{
                          backgroundColor: carrierColor(appt.carrier_id).bg,
                          color: carrierColor(appt.carrier_id).fg,
                          borderColor: carrierColor(appt.carrier_id).border,
                          height: `calc(var(--slot-h, 44px) * ${appt.slots} - 4px)`,
                        }}
                        onClick={() => onBlock(appt.appointment_id)}
                      >
                        <strong>{appt.carrier_id}</strong>
                        {appt.reference && <span>{appt.reference}</span>}
                        {appt.slots > 1 && <span className="block-time">{timeUTC(appt.start)}–{timeUTC(appt.end)} UTC</span>}
                      </button>
                    </span>
                  );
                }
                if (isCovered) return <span key={door} role="cell" className="board-cell board-cell-covered" aria-hidden="true" />;
                return (
                  <span key={door} role="cell" className="board-cell">
                    <button type="button" className="empty-cell" aria-label={`Book Door ${door} at ${hourLabel(hour)} UTC`} onClick={() => onEmptyCell(hour)}>+ Book</button>
                  </span>
                );
              })}
              <span role="cell" className="board-avail">
                {s ? `${s.booked} booked · ${s.free} free` : "—"}
              </span>
            </div>
          );
        })}
      </div>

      <div className="board-mobile" aria-label="Dock doors by appointment">
        {([1, 2] as const).map((door) => (
          <section key={door} className="mobile-door">
            <h3>Door {door}</h3>
            {byDoor(door).length === 0 && <p className="muted">No bookings this day.</p>}
            {byDoor(door).map((a) => (
              <button key={a.appointment_id} type="button" className="mobile-appt"
                style={{ backgroundColor: carrierColor(a.carrier_id).bg, color: carrierColor(a.carrier_id).fg, borderColor: carrierColor(a.carrier_id).border }}
                onClick={() => onBlock(a.appointment_id)}
                aria-label={`${a.carrier_id}, ${timeUTC(a.start)} to ${timeUTC(a.end)} UTC, Door ${door}. View appointment.`}>
                <strong>{a.carrier_id}</strong> {a.reference ?? ""}
                <span>{timeUTC(a.start)}–{timeUTC(a.end)} UTC · {a.slots} slot{a.slots > 1 ? "s" : ""}</span>
              </button>
            ))}
          </section>
        ))}
        <p className="muted">Tap “+ New booking” to book an empty hour.</p>
      </div>
    </>
  );
}
