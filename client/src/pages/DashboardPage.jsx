import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import useAuth from "../context/useAuth";
import api from "../lib/axios";

function DashboardPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([api.get("/items", { params: { status: "ACTIVE" } }), api.get("/items", { params: { status: "RESOLVED" } })])
      .then(([activeResponse, resolvedResponse]) => {
        if (active) setItems([
          ...(Array.isArray(activeResponse?.data?.items) ? activeResponse.data.items : []),
          ...(Array.isArray(resolvedResponse?.data?.items) ? resolvedResponse.data.items : []),
        ]);
      })
      .catch(() => { if (active) setError("Live item statistics are temporarily unavailable."); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [retry]);

  const userId = user?._id || user?.id;
  const myItems = userId ? items.filter((item) => item.status === "ACTIVE" && (item.userId?._id || item.userId)?.toString() === userId.toString()) : [];
  const counts = {
    lost: items.filter((item) => item.type === "LOST").length,
    found: items.filter((item) => item.type === "FOUND").length,
    active: myItems.length,
    resolved: items.filter((item) => item.status === "RESOLVED").length,
  };
  const cards = [["Lost reports", counts.lost], ["Found reports", counts.found], ["My active posts", counts.active], ["Resolved reports", counts.resolved]];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-indigo-600">Overview</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Welcome, {user?.name || "there"}</h1><p className="mt-2 text-slate-600">Report an item, explore matches, or pick up a return in progress.</p></div></div>
      <section className="motion-stagger mt-8 grid gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4"><Link className="bg-[#112c24] p-5 text-white transition-colors hover:bg-[#204638]" to="/post-item?type=LOST"><p className="text-sm font-medium text-indigo-100">Report lost</p><p className="mt-2 text-lg font-semibold">Tell the community what you lost →</p></Link><Link className="bg-white p-5 text-slate-900 transition-colors hover:bg-indigo-50" to="/post-item?type=FOUND"><p className="text-sm font-medium text-indigo-700">Report found</p><p className="mt-2 text-lg font-semibold">Help return an item →</p></Link><Link className="bg-white p-5 transition-colors hover:bg-indigo-50" to="/find-match"><p className="text-sm font-medium text-indigo-600">Find a match</p><p className="mt-2 text-lg font-semibold text-slate-900">Search by photo →</p></Link><Link className="bg-white p-5 transition-colors hover:bg-indigo-50" to="/search"><p className="text-sm font-medium text-indigo-700">AI-Powered Search</p><p className="mt-2 text-lg font-semibold text-slate-900">Describe an item to discover semantically similar reports →</p></Link></section>
      {error && <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800" role="alert"><p>{error}</p><button className="font-semibold underline" onClick={() => { setIsLoading(true); setError(""); setRetry((value) => value + 1); }} type="button">Try again</button></div>}
      <section aria-label="Item summary" aria-busy={isLoading} className="motion-stagger mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label, value]) => <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" key={label}><p className="text-sm font-medium text-slate-500">{label}</p>{isLoading ? <div aria-hidden="true" className="skeleton mt-3 h-9 w-16 rounded" /> : <p className="stat-value mt-3 text-3xl font-bold tracking-tight text-slate-900">{error ? "—" : <><span className="sr-only">{value}</span><span aria-hidden="true" className="stat-count" style={{ "--stat-count": value }} /></>}</p>}<p className="mt-2 text-xs text-slate-500">{isLoading ? "Loading live data" : error ? "Currently unavailable" : label === "My active posts" ? "Your active reports" : "Active and resolved community reports"}</p></div>)}</section>
      {!isLoading && !error && items.length === 0 && <p className="empty-entry mt-6 rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-600">No reports are available yet. Create a report to help your community reconnect.</p>}
      <section className="motion-stagger mt-8 grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-semibold text-slate-900">Your reports and requests</h2><p className="mt-2 text-sm leading-6 text-slate-600">Check your posts, respond to questions, and follow accepted requests through handover.</p><div className="mt-5 flex flex-wrap gap-3"><Link className="btn-secondary" to="/my-items">My items</Link><Link className="btn-secondary" to="/my-claims">My requests</Link><Link className="btn-secondary" to="/claims-received">Received requests</Link></div></div>
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-6"><h2 className="text-lg font-semibold text-slate-900">Make your report easier to recognize</h2><p className="mt-2 text-sm leading-7 text-slate-600">Include a clear photo, the last known location, and distinguishing details. Review possible matches carefully before arranging a return.</p><Link className="mt-5 inline-block text-sm font-semibold text-indigo-700" to="/browse">Explore active reports →</Link></div>
      </section>
    </main>
  );
}

export default DashboardPage;
