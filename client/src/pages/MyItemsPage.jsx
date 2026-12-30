import { Link } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import Icon from "../components/Icon";
import ItemCard from "../components/ItemCard";
import ResultSkeleton from "../components/ResultSkeleton";
import api from "../lib/axios";
import PostItemPage from "./PostItemPage";

function MyItemsPage() {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [success, setSuccess] = useState("");

  const loadItems = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/items/mine", { params: { ...(type ? { type } : {}), ...(status ? { status } : {}) } });
      setItems(Array.isArray(response?.data?.items) ? response.data.items : []);
    } catch (requestError) { setError(requestError.response?.data?.message || "Unable to load your items."); setItems([]); } finally { setLoading(false); }
  }, [type, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => { loadItems(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadItems, retry]);

  async function updateItem({ item, action }) {
    if (busy) return;
    setSuccess("");
    setConfirmation(null);
    setBusy(true);
    try {
      if (action === "delete") await api.delete(`/items/${item._id}`, { timeout: 60000 });
      else await api.patch(`/items/${item._id}/status`, { status: "RESOLVED" });
      await loadItems();
    } catch (requestError) {
      setError(requestError.response?.data?.message || `Unable to ${action} this item.`);
    } finally {
      setBusy(false);
    }
  }

  function finishEditing(message = "") {
    setEditing(null);
    setSuccess(message);
    window.scrollTo(0, 0);
    loadItems();
  }

  if (editing) {
    return <PostItemPage report={editing} onCancel={() => finishEditing()} onSaved={finishEditing} />;
  }

  const dialogItemName = confirmation?.item.title || "this item";
  const deleting = confirmation?.action === "delete";
  return (
    <main className="page-frame">
      <header className="mb-5 flex items-start gap-3 sm:mb-7"><span className="icon-tile mt-0.5"><Icon name="items" /></span><div><h1 className="page-title">My items</h1><p className="mt-2 text-sm text-slate-600 sm:text-base">Manage the lost and found reports you created.</p></div></header>
      <section aria-label="Item filters" className="surface grid grid-cols-2 gap-3 p-3.5 sm:max-w-lg">
        <label className="min-w-0 text-xs font-semibold text-slate-700">Type<select className="field mt-1 font-normal" onChange={(event) => setType(event.target.value)} value={type}><option value="">All types</option><option value="LOST">Lost</option><option value="FOUND">Found</option></select></label>
        <label className="min-w-0 text-xs font-semibold text-slate-700">Status<select className="field mt-1 font-normal" onChange={(event) => setStatus(event.target.value)} value={status}><option value="">Active</option><option value="HANDOVER_PENDING">Handover pending</option><option value="RESOLVED">Resolved</option></select></label>
      </section>
      {success && <p className="feedback-entry mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{success}</p>}
      {error && <div className="feedback-entry mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{error}<button className="ml-3 font-semibold underline" onClick={() => setRetry((value) => value + 1)} type="button">Retry</button></div>}
      {loading && <ResultSkeleton label="Loading your reports…" />}
      {!loading && !error && items.length === 0 && <p className="surface empty-entry mt-5 p-7 text-center text-sm text-slate-600">No items match these filters.</p>}
      {!loading && !error && items.length > 0 && (
        <section aria-label="My items" className="result-list mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => (
            <ItemCard index={index} item={item} key={item._id} actions={
              <>
                {item.status === "ACTIVE" && (item.canEdit ? (
                  <button className="btn-primary" disabled={busy} onClick={() => {
                    setEditing(item);
                    window.scrollTo(0, 0);
                  }} type="button">Edit Report</button>
                ) : <span className="w-full text-xs text-slate-600">Editing locked while a request is open.</span>)}
                {item.status === "HANDOVER_PENDING" && <Link className="btn-secondary" to="/claims-received">Manage handover</Link>}
                {item.status === "ACTIVE" && <button className="btn-secondary" disabled={busy} onClick={() => setConfirmation({ item, action: "resolve" })} type="button">Mark as resolved</button>}
                <button className="btn-secondary text-red-700 hover:border-red-200 hover:bg-red-50" disabled={busy} onClick={() => setConfirmation({ item, action: "delete" })} type="button">Delete</button>
              </>
            } />
          ))}
        </section>
      )}
      <ConfirmDialog
        danger={deleting}
        description={deleting ? `Delete “${dialogItemName}”? This cannot be undone.` : `Mark “${dialogItemName}” as resolved?`}
        label={deleting ? "Delete report" : "Mark as resolved"}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => updateItem(confirmation)}
        open={Boolean(confirmation)}
        title={deleting ? "Delete this report?" : "Resolve this report?"}
      />
    </main>
  );
}

export default MyItemsPage;
