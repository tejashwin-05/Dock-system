import { useState } from "react";
import {
  useExecuteAssistantMutation, useGetAssistantPlansQuery, usePlanAssistantMutation, useRejectAssistantMutation,
  type AssistantPlan, type AssistantResult,
} from "../../services/api";
import { formatDateTimeUTC, timeUTC } from "../../utils/dates";
import { friendlyError } from "../../utils/errors";
import { useToast } from "../../components/Toast";

function resultsFor(plan: AssistantPlan | null, extra: AssistantResult[] | undefined): AssistantResult[] {
  if (extra) return extra;
  return plan?.results ?? [];
}

export function AssistantPanel() {
  const [prompt, setPrompt] = useState("Move all AgroFresh bookings on Monday one hour later");
  const [plan, setPlan] = useState<AssistantPlan | null>(null);
  const [results, setResults] = useState<AssistantResult[] | undefined>(undefined);
  const toast = useToast();

  const plansQuery = useGetAssistantPlansQuery();
  const [planAssistant, { isLoading: planning }] = usePlanAssistantMutation();
  const [executeAssistant, { isLoading: executing }] = useExecuteAssistantMutation();
  const [rejectAssistant, { isLoading: rejecting }] = useRejectAssistantMutation();

  const pending = planning || executing || rejecting;
  const allBlocked = !plan || plan.actions.length === 0 || plan.actions.every((a) => !a.valid);
  const terminal = !!plan && plan.status !== "PROPOSED"; // executed/failed/rejected: cannot run again
  const shownResults = resultsFor(plan, results);

  async function makePlan() {
    setResults(undefined);
    try {
      const p = await planAssistant({ prompt: prompt.trim() }).unwrap();
      setPlan(p);
      toast("success", `Plan ${p.plan_id} proposed with ${p.actions.length} action(s).`);
    } catch (err) {
      toast("error", friendlyError(err));
    }
  }

  async function run() {
    if (!plan || allBlocked || terminal) return;
    try {
      const res = await executeAssistant({ plan_id: plan.plan_id }).unwrap();
      setResults(res.results ?? []);
      setPlan((prev) => (prev ? { ...prev, status: res.status, results: res.results ?? [] } : prev));
      const failed = (res.results ?? []).filter((r) => r.status !== "OK").length;
      if (failed === 0) toast("success", "Plan executed successfully.");
      else toast("error", `Plan finished with ${failed} failed or blocked action(s). See results below.`);
    } catch (err) {
      toast("error", friendlyError(err));
    }
  }

  async function reject() {
    if (!plan) return;
    try {
      await rejectAssistant({ plan_id: plan.plan_id }).unwrap();
      setPlan((prev) => (prev ? { ...prev, status: "REJECTED" } : prev));
      toast("success", "Plan rejected.");
    } catch (err) {
      toast("error", friendlyError(err));
    }
  }

  return (
    <div className="assistant">
      <label className="field">
        <span>Planning prompt</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          placeholder="e.g. Move all AgroFresh bookings on Monday one hour later"
          aria-label="Planning prompt"
        />
      </label>
      <div className="assistant-actions">
        <button type="button" className="btn btn-secondary" onClick={makePlan} disabled={pending || !prompt.trim()}>
          {planning ? "Planning…" : "Plan"}
        </button>
      </div>

      {plan && (
        <section aria-label="Proposed plan preview" className="plan-preview">
          <h2>Preview — plan <span className="mono">{plan.plan_id}</span> <span className="badge badge-neutral">{plan.status}</span></h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Type</th><th>Carrier</th><th>Time (UTC)</th><th>Slots</th><th>Door</th><th>Status</th></tr></thead>
              <tbody>
                {plan.actions.map((a, i) => (
                  <tr key={i}>
                    <td><span className={`badge ${a.type === "CANCEL" ? "badge-cancelled" : "badge-booked"}`}>{a.type === "CANCEL" ? "Cancel" : "Book"}</span></td>
                    <td>{a.carrier_id}{a.reference ? <span className="muted"> · {a.reference}</span> : null}</td>
                    <td>
                      {a.type === "CANCEL"
                        ? <span className="struck">{formatDateTimeUTC(a.start)}</span>
                        : `${formatDateTimeUTC(a.start)}${a.end ? ` – ${timeUTC(a.end)}` : ""}`}
                    </td>
                    <td>{a.slots}</td>
                    <td>{a.door ?? "—"}</td>
                    <td>{a.valid ? <span className="ok-text">✓ OK</span> : <span className="error-text">✕ Blocked{a.reason ? ` — ${a.reason}` : ""}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" onClick={reject} disabled={pending || terminal}>Reject</button>
            <button type="button" className="btn btn-primary" onClick={run} disabled={pending || allBlocked || terminal}>
              {executing ? "Running…" : "Confirm and run"}
            </button>
          </div>
          {allBlocked && <p className="hint" role="status">Every action is blocked, so this plan cannot be run.</p>}
        </section>
      )}

      {shownResults.length > 0 && (
        <section aria-label="Execution results" className="plan-preview">
          <h2>Results</h2>
          <ul className="result-list">
            {shownResults.map((r, i) => (
              <li key={i}>
                <span className={r.status === "OK" ? "ok-text" : "error-text"}>{r.status === "OK" ? "✓" : "✕"} {r.status}</span>{" "}
                {r.type ? `${r.type} ` : ""}{r.carrier_id ?? ""}{r.start ? ` · ${formatDateTimeUTC(r.start)}` : ""}
                {(r.reason || r.message || r.error) && <span className="muted"> — {r.reason || r.message || r.error}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Plan history" className="plan-preview">
        <h2>History</h2>
        {plansQuery.isLoading && <div className="skeleton-stack" aria-busy="true"><div className="skeleton" /><div className="skeleton short" /></div>}
        {plansQuery.isError && (
          <div role="alert"><p>{friendlyError(plansQuery.error)}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => plansQuery.refetch()}>Retry</button></div>
        )}
        {!plansQuery.isLoading && !plansQuery.isError && (plansQuery.data ?? []).length === 0 && (
          <p className="muted">No plans yet. Describe a change above and choose “Plan”.</p>
        )}
        {(plansQuery.data ?? []).length > 0 && (
          <ul className="history-list">
            {plansQuery.data!.map((p) => (
              <li key={p.plan_id}>
                <span className="mono">{p.plan_id}</span>
                <span className={`badge ${p.status === "EXECUTED" ? "badge-booked" : p.status === "REJECTED" ? "badge-cancelled" : "badge-neutral"}`}>{p.status}</span>
                <span className="muted">{p.prompt ?? `${p.actions.length} action(s)`}</span>
                {(p.created_at || p.createdAt) && <span className="muted">{formatDateTimeUTC((p.created_at ?? p.createdAt)!)}</span>}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setPlan(p); setResults(p.results); }} aria-label={`Load plan ${p.plan_id}`}>Load</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
