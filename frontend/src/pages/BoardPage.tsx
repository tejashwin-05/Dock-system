import { useState } from "react";
import { useGetAppointmentsQuery, useGetScheduleQuery } from "../services/api";
import { DateNav } from "../components/DateNav";
import { BoardGrid } from "../features/schedule/BoardGrid";
import { BookingForm } from "../features/appointments/BookingForm";
import { AppointmentDrawer } from "../features/appointments/AppointmentDrawer";
import { friendlyError } from "../utils/errors";
import { todayUTC } from "../utils/dates";

export function BoardPage() {
  const [date, setDate] = useState(todayUTC());
  const [bookingHour, setBookingHour] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const appts = useGetAppointmentsQuery({ date, status: "BOOKED" });
  const sched = useGetScheduleQuery(date);
  const loading = appts.isLoading || sched.isLoading;
  const error = appts.error ?? sched.error;

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Dock board</h1>
          <p className="subtitle">2 doors · 06:00–22:00 UTC · all times UTC</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setBookingHour(9)}>+ New booking</button>
      </div>

      <DateNav date={date} onChange={setDate} />

      {loading && (
        <div className="board-skeleton" aria-busy="true" aria-label="Loading schedule">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton board-skel-row" />)}
          <span className="sr-only">Loading schedule…</span>
        </div>
      )}
      {!loading && error && (
        <div className="empty-state" role="alert">
          <p>{friendlyError(error)}</p>
          <button type="button" className="btn btn-secondary" onClick={() => { appts.refetch(); sched.refetch(); }}>Retry</button>
        </div>
      )}
      {!loading && !error && (
        <>
          <BoardGrid
            appointments={appts.data ?? []}
            schedule={sched.data ?? []}
            onEmptyCell={(h) => setBookingHour(h)}
            onBlock={(id) => setSelectedId(id)}
          />
          {(appts.data ?? []).length === 0 && (
            <p className="empty-note">No bookings for this day yet — click any empty cell to book it.</p>
          )}
        </>
      )}

      {bookingHour !== null && (
        <BookingForm initialDate={date} initialHour={bookingHour} onClose={() => setBookingHour(null)} />
      )}
      <AppointmentDrawer appointmentId={selectedId} onClose={() => setSelectedId(null)} />
    </main>
  );
}
