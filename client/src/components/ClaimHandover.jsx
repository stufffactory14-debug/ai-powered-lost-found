import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import api from "../lib/axios";

export default function ClaimHandover({ claimId, completedAt, onComplete }) {
  const [handover, setHandover] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const reduced = useReducedMotion();

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    let saved = false;
    try {
      if (action) {
        const { data } = await api.post(`/claims/${claimId}/${action}`);
        if (!data?.success) throw new Error("Unconfirmed change.");
        saved = true;
        if (action === "confirm-receipt") {
          setHandover((current) => ({ ...current, completedAt: data.completedAt, status: "RESOLVED", canConfirm: false }));
          onComplete();
          return;
        }
        setHandover((current) => ({ ...current, consented: true }));
      }
      const { data } = await api.get(`/claims/${claimId}/handover`);
      setHandover(data);
    } catch (requestError) {
      setError(saved ? "Consent saved. Refresh handover to check contact availability."
        : requestError.response?.data?.message || "Could not confirm the current status. Refresh handover before retrying.");
    } finally {
      setBusy(false);
    }
  }

  const receiptDate = handover?.completedAt || completedAt;
  const isComplete = Boolean(receiptDate) || handover?.status === "RESOLVED";
  const buttonClass = "rounded-lg border border-indigo-200 bg-panel px-3 py-2 font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50";
  return (
    <motion.section layout={reduced ? false : "position"} className="mt-4 space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3.5 text-sm leading-6 text-slate-700 sm:p-4" aria-busy={busy}>
      <h3 className="flex items-center gap-2 text-base font-bold text-slate-900"><Icon className="text-indigo-700" name={isComplete ? "check" : "claims"} size={18} />{isComplete ? "Handover complete" : "Handover pending"}</h3>
      <div className="handover-rail" aria-hidden="true"><motion.div animate={{ scaleX: isComplete ? 1 : .5 }} className="handover-fill" data-complete={isComplete} initial={false} transition={{ duration: reduced ? 0 : .4, ease: "easeOut" }} /></div>
      <ol aria-label="Handover progress" className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
        <li className="handover-step inline-flex items-center gap-2 font-medium text-indigo-800" data-complete="true">
          Request accepted
        </li>
        <li aria-current={isComplete ? undefined : "step"} className="handover-step inline-flex items-center gap-2 font-medium text-indigo-800" data-complete={isComplete}>
          <span className="status-entry" key={isComplete}>{isComplete ? "Receipt confirmed" : "Awaiting receipt"}</span>
        </li>
      </ol>
      {receiptDate && <p className="feedback-entry font-medium text-indigo-700">Receipt confirmed on {new Date(receiptDate).toLocaleDateString()}.</p>}
      <p>Contact details become available after both participants agree to share their email addresses.</p>
      {handover?.email && <p className="feedback-entry break-words rounded-md border border-indigo-200 bg-panel p-3"><strong>Contact email:</strong> {handover.email}</p>}
      {handover?.consented && !handover.bothConsented && <p className="feedback-entry" role="status">Your consent is saved. Waiting for the other participant.</p>}
      {error && <p className="text-rose-700" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={busy} onClick={() => run()} type="button">{busy ? "Loading…" : handover ? "Refresh handover" : "View handover"}</button>
        {handover && !isComplete && !handover.consented && <button className={buttonClass} disabled={busy} onClick={() => run("contact-consent")} type="button">Share my email</button>}
        {handover?.canConfirm && <button className="btn-primary" disabled={busy} onClick={() => setConfirming(true)} type="button">Confirm receipt</button>}
      </div>
      <ConfirmDialog open={confirming} title="Confirm receipt" description="Confirm that you received the item to complete this handover." label="Confirm receipt" onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); run("confirm-receipt"); }} />
    </motion.section>
  );
}
