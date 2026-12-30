import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import Icon from "../components/Icon";
import { Link } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import ClaimHandover from "../components/ClaimHandover";
import ResultSkeleton from "../components/ResultSkeleton";
import api from "../lib/axios";

const STATUS_STYLES = {
  PENDING: "bg-amber-50 text-amber-700 ring-amber-600/20",
  ACCEPTED: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

function claimItemId(claim) {
  return typeof claim?.itemId === "object" ? claim.itemId?._id : claim?.itemId;
}

function ClaimsPage() {
  const reduced = useReducedMotion();
  const [claims, setClaims] = useState([]);
  const [items, setItems] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionClaimId, setActionClaimId] = useState("");
  const [clarificationClaimId, setClarificationClaimId] = useState("");
  const [clarificationQuestions, setClarificationQuestions] = useState({});
  const [retry, setRetry] = useState(0);
  const [confirmation, setConfirmation] = useState(null);

  const loadClaims = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/claims/received");
      const receivedClaims = Array.isArray(response?.data?.claims) ? response.data.claims : [];
      setClaims(receivedClaims);

      const itemIds = [...new Set(receivedClaims.map(claimItemId).filter(Boolean))];
      const itemResults = await Promise.all(itemIds.map(async (itemId) => {
        try {
          const itemResponse = await api.get(`/items/${itemId}`);
          return [itemId, itemResponse?.data?.item || null];
        } catch {
          return [itemId, null];
        }
      }));
      setItems(Object.fromEntries(itemResults));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load received claims.");
      setClaims([]);
      setItems({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { loadClaims(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadClaims, retry]);

  async function reviewClaim(claim, status) {
    if (loading || actionClaimId || clarificationClaimId) return;
    setConfirmation(null);

    setActionClaimId(claim._id);
    setError("");
    setNotice("");
    try {
      await api.patch(`/claims/${claim._id}/review`, { status });
      setNotice(`Claim ${status === "ACCEPTED" ? "accepted" : "rejected"} successfully.`);
      await loadClaims();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review this claim. It may already have been reviewed.");
    } finally {
      setActionClaimId("");
    }
  }

  async function requestClarification(claim) {
    if (loading || actionClaimId || clarificationClaimId) return;
    const question = (clarificationQuestions[claim._id] || "").trim();
    if (!question) {
      setError("Please enter a clarification question.");
      return;
    }

    setClarificationClaimId(claim._id);
    setError("");
    setNotice("");
    try {
      await api.post(`/claims/${claim._id}/clarification-request`, { question });
      setNotice("Clarification request sent.");
      setClarificationQuestions((current) => ({ ...current, [claim._id]: "" }));
      await loadClaims();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to request clarification.");
    } finally {
      setClarificationClaimId("");
    }
  }

  return (
    <main className="page-frame">
      <div>
        <h1 className="page-title flex items-center gap-3"><span className="icon-tile"><Icon name="inbox" /></span>Received requests</h1>
        <p className="mt-2 text-slate-600">Review claims submitted for the items you reported.</p>
      </div>

      {notice && <div className="feedback-entry mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</div>}
      {error && <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700" role="alert"><span>{error}</span><button className="font-semibold underline" onClick={() => setRetry((value) => value + 1)} type="button">Retry</button></div>}
      {loading && claims.length === 0 && <ResultSkeleton label="Loading received requests…" />}
      {!loading && !error && claims.length === 0 && <div className="empty-entry mt-10 rounded-2xl border border-dashed border-slate-300 bg-panel p-10 text-center"><h2 className="font-semibold text-slate-900">No claims to review</h2><p className="mt-2 text-sm text-slate-600">Ownership claims and recovery requests will appear here.</p></div>}

      {claims.length > 0 && <section aria-busy={loading} aria-label="Received claims" className="result-list mt-5 grid items-start gap-4 xl:grid-cols-2">
        {claims.map((claim, index) => {
          const itemId = claimItemId(claim);
          const item = items[itemId];
          const isPending = claim.status === "PENDING";
          const isBusy = actionClaimId === claim._id;
          const isRequestingClarification = clarificationClaimId === claim._id;
          const canAccept = item?.status === "ACTIVE" && (!claim.clarificationQuestion || claim.clarificationReply);
          return (
            <motion.article animate={{ opacity: 1, y: 0 }} className="surface min-w-0 overflow-hidden" initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 12 }} key={claim._id} layout={reduced ? false : "position"} transition={{ duration: reduced ? 0 : .28, delay: reduced ? 0 : Math.min(index, 6) * .045 }}>
              <div className="flex gap-2.5 border-b border-slate-200 p-3.5 sm:gap-4 sm:p-5">
                {item?.imageUrl ? <img alt={item.title || "Claimed item"} className="h-12 w-12 sm:h-16 sm:w-16 shrink-0 rounded-xl object-cover" src={item.imageUrl} /> : <div className="flex h-12 w-12 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-center text-[.65rem] text-slate-600">No image</div>}
                <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Claim for</p><h2 className="mt-1 truncate text-lg font-semibold text-slate-900">{item?.title || "Item unavailable"}</h2><p className="mt-1 text-sm text-slate-500">{item ? `${item.type || "Item"} · ${item.location || "Location unavailable"}` : `Item ID: ${itemId || "Unavailable"}`}</p></div>
                <span aria-live="polite" className={`h-fit shrink-0 rounded-md px-2 py-1 text-[.66rem] font-semibold ring-1 ${STATUS_STYLES[claim.status] || "bg-slate-100 text-slate-700 ring-slate-500/20"}`}><motion.span animate={{ opacity: 1, y: 0 }} className="inline-block" initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 4 }} key={claim.status} transition={{ duration: reduced ? 0 : .23 }}>{claim.status || "UNKNOWN"}</motion.span></span>
              </div>
              <div className="p-5"><dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</dt><dd className="mt-1 text-slate-800">{item?.category || "Unavailable"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item status</dt><dd className="mt-1 text-slate-800">{item?.status || "Unavailable"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submitted</dt><dd className="mt-1 text-slate-800">{claim.createdAt ? new Date(claim.createdAt).toLocaleDateString() : "Unavailable"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reviewed</dt><dd className="mt-1 text-slate-800">{claim.reviewedAt ? new Date(claim.reviewedAt).toLocaleDateString() : "Not reviewed"}</dd></div></dl><div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">{claim.kind === "RECOVERY_REQUEST" ? "Recovery request · finder message" : "Ownership claim · verification answer"}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{claim.finderMessage || claim.verificationAnswer || "Message unavailable"}</p></div>{claim.clarificationQuestion && <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50/70 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Clarification question</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{claim.clarificationQuestion}</p>{claim.clarificationReply ? <><p className="mt-4 text-xs font-semibold uppercase tracking-wide text-amber-700">Claimant&apos;s reply</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{claim.clarificationReply}</p></> : <p className="mt-3 text-sm text-amber-800">Waiting for the claimant&apos;s reply.</p>}</div>}{isPending && item?.status === "ACTIVE" && !claim.clarificationQuestion && <form className="mt-6 rounded-xl border border-slate-200 bg-workspace p-4" onSubmit={(event) => { event.preventDefault(); requestClarification(claim); }}><label className="block text-sm font-semibold text-slate-700" htmlFor={`clarification-${claim._id}`}>Request more information</label><textarea className="mt-2 min-h-24 w-full rounded-lg border border-slate-300 bg-panel px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200" disabled={Boolean(clarificationClaimId)} id={`clarification-${claim._id}`} maxLength={500} onChange={(event) => setClarificationQuestions((current) => ({ ...current, [claim._id]: event.target.value }))} placeholder="Ask the claimant for one specific detail" required value={clarificationQuestions[claim._id] || ""} /><button className="mt-3 rounded-lg border border-amber-300 bg-panel px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60" disabled={Boolean(actionClaimId || clarificationClaimId)} type="submit">{isRequestingClarification ? "Sending..." : "Request More Information"}</button></form>}{isPending && <div className="mt-6 flex flex-wrap gap-3"><button className="btn-primary" disabled={!canAccept || Boolean(actionClaimId || clarificationClaimId)} onClick={() => setConfirmation({ claim, status: "ACCEPTED" })} type="button">{isBusy ? "Updating..." : "Accept request"}</button><button className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60" disabled={Boolean(actionClaimId || clarificationClaimId)} onClick={() => setConfirmation({ claim, status: "REJECTED" })} type="button">Reject request</button></div>}</div>
              {item && <Link className="mx-5 mb-4 inline-block text-sm font-semibold text-indigo-700" to={`/items/${item._id}`}>View item details</Link>}
              {claim.status === "ACCEPTED" && (item?.status === "HANDOVER_PENDING" || item?.handoverCompletedAt) && (
                <div className="px-5 pb-5"><ClaimHandover claimId={claim._id} completedAt={item.handoverCompletedAt} onComplete={loadClaims} /></div>
              )}
            </motion.article>
          );
        })}
      </section>}
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={confirmation?.status === "ACCEPTED" ? "Accept this request?" : "Reject this request?"}
        description={confirmation?.status === "ACCEPTED" ? "The accepted request will move to handover." : "This request will be closed without a handover."}
        label={confirmation?.status === "ACCEPTED" ? "Accept request" : "Reject request"}
        danger={confirmation?.status === "REJECTED"}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => reviewClaim(confirmation.claim, confirmation.status)}
      />
    </main>
  );
}

export default ClaimsPage;
