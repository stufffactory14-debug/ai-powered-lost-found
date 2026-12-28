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
    <section className="mt-5 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm">
      <h3 className="font-semibold text-slate-900">{isComplete ? "Handover complete" : "Handover pending"}</h3>
      {receiptDate && <p>Receipt confirmed on {new Date(receiptDate).toLocaleDateString()}.</p>}
      <p>Each participant can choose to share their email address. The other person’s email appears after both agree.</p>
      {handover?.email && <p className="break-all"><strong>Contact email:</strong> {handover.email}</p>}
      {handover?.consented && !handover.bothConsented && <p role="status">Your consent is saved. Waiting for the other participant.</p>}
      {error && <p className="text-rose-700" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={busy} onClick={() => run()} type="button">{busy ? "Loading…" : handover ? "Refresh handover" : "View handover"}</button>
        {handover && !isComplete && !handover.consented && <button className={buttonClass} disabled={busy} onClick={() => run("contact-consent")} type="button">Share my email</button>}
        {handover?.canConfirm && <button className={buttonClass} disabled={busy} onClick={() => { if (window.confirm("Confirm that you received the item?")) run("confirm-receipt"); }} type="button">Confirm receipt</button>}
      </div>
    </section>
  );
}
