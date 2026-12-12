import { useState } from "react";
import { useGetAppointmentsQuery, useCancelAppointmentMutation, type AppointmentStatus } from "../services/api";
import { formatDateTimeUTC, todayUTC } from "../utils/dates";
import { friendlyError } from "../utils/errors";
import { AppointmentDrawer } from "../features/appointments/AppointmentDrawer";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";

type StatusFilter = "ALL" | AppointmentStatus;

export function AppointmentsPage() {
  const [date, setDate] = useState(todayUTC());
  const [carrier, setCarrier] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const toast = useToast();

  const { data, isLoading, isFetching, isError, error, refetch } = useGetAppointmentsQuery({
    date: date || undefined,
    carrier_id: carrier.trim() || undefined,
    status: status === "ALL" ? undefined : status,
  });
  const [cancelAppointment, { isLoading: cancelling }] = useCancelAppointmentMutation();

  async function doCancel() {
    if (!cancellingId) return;
    try {
      await cancelAppointment(cancellingId).unwrap();
      toast("success", "Appointment cancelled. The door and carrier slots have been released.");
    } catch (err) {
      toast("error", friendlyError(err));
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Appointments</h1>
          <p className="subtitle">All times shown in UTC</p>
        </div>
      </div>

      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filter appointments">
        <label className="field">
          <span>Date (UTC)</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Carrier ID</span>
          <input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="e.g. AgroFresh" aria-label="Filter by carrier ID" />
        </label>
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Filter by status">
            <option value="ALL">All</option>
            <option value="BOOKED">Booked</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <button type="button" className="btn btn-secondary filter-action" onClick={() => refetch()} disabled={isFetching}>Refresh</button>
      </form>

      {isLoading && (
        <div className="table-wrap" aria-busy="true" aria-label="Loading appointments">
          <div className="skeleton" /> <div className="skeleton" /> <div className="skeleton" /> <div className="skeleton short" />
        </div>
      )}
      {isError && !isLoading && (
        <div className="empty-state" role="alert">
          <p>{friendlyError(error)}</p>
          <button type="button" className="btn btn-secondary" onClick={() => refetch()}>Retry</button>
        </div>
      )}
      {!isLoading && !isError && (data ?? []).length === 0 && (
        <div className="empty-state">
          <p><strong>No appointments found.</strong></p>
          <p className="muted">Try a different date, carrier or status — or book a new appointment from the dock board.</p>
        </div>
      )}
      {!isLoading && !isError && (data ?? []).length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Start (UTC)</th><th>End (UTC)</th><th>Door</th><th>Carrier</th>
                <th>Reference</th><th>Slots</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data!.map((a) => (
                <tr key={a.appointment_id}>
                  <td className={a.status === "CANCELLED" ? "struck" : ""}>{formatDateTimeUTC(a.start)}</td>
                  <td className={a.status === "CANCELLED" ? "struck" : ""}>{formatDateTimeUTC(a.end)}</td>
                  <td>{a.door ?? "—"}</td>
                  <td>{a.carrier_id}</td>
                  <td>{a.reference ?? "—"}</td>
                  <td>{a.slots}</td>
                  <td>
                    <span className={`badge ${a.status === "BOOKED" ? "badge-booked" : "badge-cancelled"}`}>
                      {a.status === "BOOKED" ? "● Booked" : "✕ Cancelled"}
                    </span>
                  </td>
                  <td>
                    <span className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedId(a.appointment_id)} aria-label={`View appointment ${a.appointment_id}`}>View</button>
                      {a.status === "BOOKED" && (
                        <button type="button" className="btn btn-ghost btn-sm btn-text-danger" onClick={() => setCancellingId(a.appointment_id)} aria-label={`Cancel appointment ${a.appointment_id}`}>Cancel</button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppointmentDrawer appointmentId={selectedId} onClose={() => setSelectedId(null)} />
      <ConfirmDialog
        open={cancellingId !== null}
        message="Cancel this appointment? The door and the carrier's slots will be released."
        pending={cancelling}
        onConfirm={doCancel}
        onClose={() => setCancellingId(null)}
      />
    </main>
  );
}
