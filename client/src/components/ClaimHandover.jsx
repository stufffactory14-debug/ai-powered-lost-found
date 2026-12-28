import { useState } from "react";
import api from "../lib/axios";

export default function ClaimHandover({ claimId, completedAt, onComplete }) {
  const [handover, setHandover] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      if (action) await api.post(`/claims/${claimId}/${action}`);
      const { data } = await api.get(`/claims/${claimId}/handover`);
      setHandover(data);
      if (action === "confirm-receipt") onComplete();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update handover. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const receiptDate = handover?.completedAt || completedAt;
  const isComplete = Boolean(receiptDate) || handover?.status === "RESOLVED";
  const buttonClass = "rounded-lg border border-indigo-200 bg-white px-3 py-2 font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50";
  return (
    <section className="mt-5 space-y-3 border-l-2 border-indigo-400 bg-indigo-50 p-4 text-sm leading-6 text-slate-700" aria-busy={busy}>
      <h3 className="text-base font-semibold text-slate-900">{isComplete ? "Handover complete" : "Handover pending"}</h3>
      <ol aria-label="Handover progress" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <li className="handover-step inline-flex items-center gap-2 font-medium text-indigo-800" data-complete="true">
          <span aria-hidden="true" className="handover-dot h-2 w-2 rounded-full border border-indigo-400" /> Request accepted
        </li>
        <li aria-current={isComplete ? undefined : "step"} className="handover-step inline-flex items-center gap-2 font-medium text-indigo-800" data-complete={isComplete}>
          <span aria-hidden="true" className="handover-dot h-2 w-2 rounded-full border border-indigo-400" />
          <span className="status-entry" key={isComplete}>{isComplete ? "Receipt confirmed" : "Awaiting receipt"}</span>
        </li>
      </ol>
      {receiptDate && <p className="feedback-entry font-medium text-indigo-700">Receipt confirmed on {new Date(receiptDate).toLocaleDateString()}.</p>}
      <p>Contact details become available after both participants agree to share their email addresses.</p>
      {handover?.email && <p className="feedback-entry break-words rounded-md border border-indigo-200 bg-white p-3"><strong>Contact email:</strong> {handover.email}</p>}
      {handover?.consented && !handover.bothConsented && <p className="feedback-entry" role="status">Your consent is saved. Waiting for the other participant.</p>}
      {error && <p className="text-rose-700" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={busy} onClick={() => run()} type="button">{busy ? "Loading…" : handover ? "Refresh handover" : "View handover"}</button>
        {handover && !isComplete && !handover.consented && <button className={buttonClass} disabled={busy} onClick={() => run("contact-consent")} type="button">Share my email</button>}
        {handover?.canConfirm && <button className={buttonClass} disabled={busy} onClick={() => { if (window.confirm("Confirm that you received the item?")) run("confirm-receipt"); }} type="button">Confirm receipt</button>}
      </div>
    </section>
  );
}
