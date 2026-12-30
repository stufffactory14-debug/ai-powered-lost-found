import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Icon from "../components/Icon";
import api from "../lib/axios";
import ResultSkeleton from "../components/ResultSkeleton";
import useAuth from "../context/useAuth";

function idValue(value) {
  return typeof value === "object" ? value?._id || value?.id : value;
}

function ItemDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [item, setItem] = useState(null);
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [claimError, setClaimError] = useState("");
  const [claimSuccess, setClaimSuccess] = useState("");
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimSubmitted, setClaimSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    api.get(`/items/${id}`)
      .then((response) => {
        if (!response.data?.item?._id) throw new Error("Missing report.");
        if (active) setItem(response.data.item);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load item.");
      });
    return () => { active = false; };
  }, [id]);

  async function submitClaim(event) {
    event.preventDefault();
    if (submittingClaim || claimSubmitted) return;
    const trimmedAnswer = answer.trim();
    if (!trimmedAnswer) {
      setClaimError("Please enter a verification answer.");
      return;
    }

    setSubmittingClaim(true);
    setClaimError("");
    setClaimSuccess("");
    try {
      await api.post("/claims", {
        itemId: id,
        reportRevision: item.editRevision ?? 0,
        ...(item.type === "LOST" ? { kind: "RECOVERY_REQUEST", finderMessage: trimmedAnswer } : { verificationAnswer: trimmedAnswer }),
      });
      setClaimSuccess("Your request was submitted and is pending review.");
      setClaimSubmitted(true);
      setAnswer("");
    } catch (requestError) {
      setClaimError(requestError.response?.data?.message || "Unable to submit your claim. Please try again.");
    } finally {
      setSubmittingClaim(false);
    }
  }

  if (error) return <main className="mx-auto max-w-3xl px-6 py-12"><p className="rounded-lg bg-red-50 p-4 text-red-700" role="alert">{error}</p><Link className="mt-4 inline-block text-indigo-700" to="/browse">Back to browse</Link></main>;
  if (!item) return <main className="mx-auto max-w-3xl px-6 py-12"><ResultSkeleton label="Loading item details…" /></main>;

  const ownerId = idValue(item.userId);
  const currentUserId = idValue(user);
  const isOwner = ownerId && currentUserId && String(ownerId) === String(currentUserId);
  const isRecovery = item.type === "LOST";
  const canRecover = Boolean(user) && isRecovery && item.status === "ACTIVE" && !isOwner;
  const canClaim = Boolean(user) && item.type === "FOUND" && item.status === "ACTIVE" && !isOwner;

  return (
    <main className="page-frame max-w-5xl">
      <Link className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline" to="/browse"><Icon name="back" size={16} /> Back to browse</Link>
      <article className={`surface mt-4 grid overflow-hidden ${item.imageUrl ? "md:grid-cols-[.8fr_1fr]" : ""}`}>
        {item.imageUrl && <div className="item-card-media grid min-h-40 place-items-center overflow-hidden border-b border-slate-200 md:border-r md:border-b-0"><img alt={item.title} className="max-h-[21rem] w-full object-contain" src={item.imageUrl} /></div>}
        <div className="min-w-0 p-4 sm:p-6">
          <span className={`inline-flex rounded-md px-2 py-1 text-xs font-bold ${isRecovery ? "bg-orange-50 text-orange-800" : "bg-emerald-50 text-emerald-800"}`}>{item.type}</span>
          <h1 className="page-title mt-2">{item.title}</h1>
          <p className="mt-3 leading-7 break-words text-slate-600">{item.description}</p>
          <dl className="mt-6 grid gap-4 sm:grid-cols-3"><div><dt className="text-xs font-semibold uppercase text-slate-500">Category</dt><dd className="mt-1">{item.category}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Location</dt><dd className="mt-1">{item.location}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Status</dt><dd className="mt-1">{item.status}</dd></div></dl>
        </div>
      </article>

      {canRecover && !showRecoveryForm && !claimSubmitted && <button className="btn-primary mt-4" onClick={() => setShowRecoveryForm(true)} type="button">I Found This Item</button>}
      {(canClaim || (canRecover && showRecoveryForm)) && !claimSubmitted && <section className="surface mt-4 p-4 sm:p-6" aria-labelledby="claim-heading">
        <h2 className="text-xl font-semibold text-slate-900" id="claim-heading">{isRecovery ? "Send a recovery request" : "Submit a Claim"}</h2>
        {isRecovery ? <p className="mt-2 text-sm text-slate-600">Tell the report creator where or how you found the item.</p> : typeof item.verificationQuestion === "string" && item.verificationQuestion.trim()
          ? <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Owner’s verification question</p><p className="mt-2 text-sm text-slate-800">{item.verificationQuestion}</p></div>
          : <p className="mt-2 text-sm text-slate-600">No custom question was provided. Describe a detail that helps the finder verify this item is yours.</p>}
        <form className="mt-5" onSubmit={submitClaim}>
          <label className="block text-sm font-medium text-slate-700" htmlFor="verification-answer">{isRecovery ? "Finder message" : "Verification answer"}</label>
          <textarea className="mt-2 min-h-28 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200" disabled={submittingClaim} id="verification-answer" maxLength={500} onChange={(event) => setAnswer(event.target.value)} placeholder={isRecovery ? "Where or how you found it" : "Enter your answer"} required value={answer} />
          {claimError && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{claimError}</p>}
          <button className="mt-4 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60" disabled={submittingClaim} type="submit">{submittingClaim ? "Submitting..." : isRecovery ? "Send request" : "Submit Claim"}</button>
        </form>
      </section>}

      {claimSubmitted && <section className="feedback-entry mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-800" role="status"><h2 className="font-semibold">Request submitted</h2><p className="mt-1 text-sm">{claimSuccess}</p></section>}
      {!canClaim && !claimSubmitted && item.type === "FOUND" && item.status !== "ACTIVE" && <p className="mt-6 rounded-xl bg-slate-100 p-4 text-sm text-slate-600">Claims are closed because this item is no longer active.</p>}
      {!canClaim && !claimSubmitted && item.type === "FOUND" && item.status === "ACTIVE" && isOwner && <p className="mt-6 rounded-xl bg-slate-100 p-4 text-sm text-slate-600">You cannot claim your own item.</p>}
    </main>
  );
}

export default ItemDetailsPage;
