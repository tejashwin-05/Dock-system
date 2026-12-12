import { useState } from "react";
import { useCancelAppointmentMutation, useGetAppointmentQuery } from "../../services/api";
import { formatDateTimeUTC, timeUTC } from "../../utils/dates";
import { friendlyError } from "../../utils/errors";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useToast } from "../../components/Toast";

interface Props { appointmentId: string | null; onClose: () => void }

export function AppointmentDrawer({ appointmentId, onClose }: Props) {
  const [confirming, setConfirming] = useState(false);
  const toast = useToast();
  const { data: appt, isLoading, isError, error, refetch } = useGetAppointmentQuery(appointmentId ?? "", {
    skip: !appointmentId,
  });
  const [cancelAppointment, { isLoading: cancelling }] = useCancelAppointmentMutation();

  async function doCancel() {
    if (!appt) return;
    try {
      await cancelAppointment(appt.appointment_id).unwrap();
      toast("success", "Appointment cancelled. The door and carrier slots have been released.");
      setConfirming(false);
      onClose();
    } catch (err) {
      const msg = friendlyError(err);
      toast("error", msg);
      setConfirming(false);
    }
  }

  if (!appointmentId) return null;
  return (
    <>
      <div className="overlay overlay-side" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
          <div className="dialog-head">
            <h2 id="drawer-title">Appointment</h2>
            <button type="button" className="icon-btn" aria-label="Close appointment details" onClick={onClose}>×</button>
          </div>
          {isLoading && <div className="skeleton-stack" aria-busy="true"><div className="skeleton" /><div className="skeleton" /><div className="skeleton short" /></div>}
          {isError && (
            <div className="empty-state" role="alert">
              <p>{friendlyError(error)}</p>
              <button type="button" className="btn btn-secondary" onClick={() => refetch()}>Retry</button>
            </div>
          )}
          {appt && (
            <>
              <span className={`badge ${appt.status === "BOOKED" ? "badge-booked" : "badge-cancelled"}`}>
                {appt.status === "BOOKED" ? "● Booked" : "✕ Cancelled"}
              </span>
              <dl className="detail-list">
                <div><dt>Carrier</dt><dd>{appt.carrier_id}</dd></div>
                <div><dt>Reference</dt><dd>{appt.reference ?? "—"}</dd></div>
                <div><dt>Door</dt><dd>{appt.door ? `Door ${appt.door}` : "—"}</dd></div>
                <div><dt>Start (UTC)</dt><dd className={appt.status === "CANCELLED" ? "struck" : ""}>{formatDateTimeUTC(appt.start)}</dd></div>
                <div><dt>End (UTC)</dt><dd className={appt.status === "CANCELLED" ? "struck" : ""}>{formatDateTimeUTC(appt.end)}</dd></div>
                <div><dt>Duration</dt><dd>{appt.slots} slot{appt.slots > 1 ? "s" : ""} · {timeUTC(appt.start)}–{timeUTC(appt.end)} UTC</dd></div>
                <div><dt>Created</dt><dd>{formatDateTimeUTC(appt.created_at)}</dd></div>
                <div><dt>ID</dt><dd className="mono">{appt.appointment_id}</dd></div>
              </dl>
              {appt.status === "BOOKED" && (
                <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>Cancel appointment</button>
              )}
            </>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={confirming}
        message="Cancel this appointment? The door and the carrier's slots will be released."
        pending={cancelling}
        onConfirm={doCancel}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
