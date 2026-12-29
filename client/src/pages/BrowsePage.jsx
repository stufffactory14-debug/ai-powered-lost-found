import { useEffect, useMemo, useState } from "react";
import ResultSkeleton from "../components/ResultSkeleton";
import ItemCard from "../components/ItemCard";
import Icon from "../components/Icon";
import api from "../lib/axios";

function BrowsePage() {
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get("/items", { params: { ...(type ? { type } : {}), ...(category.trim() ? { category: category.trim() } : {}) } })
      .then((response) => { if (active) { setItems(Array.isArray(response?.data?.items) ? response.data.items : []); setError(""); } })
      .catch(() => { if (active) { setItems([]); setError("Items are unavailable right now."); } })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [type, category, retryKey]);

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return items;
    return items.filter((item) => [item?.title, item?.description, item?.location].some((value) => typeof value === "string" && value.toLowerCase().includes(normalizedQuery)));
  }, [items, query]);
  const hasFilters = Boolean(type || category || query);

  function clearFilters() { setError(""); setType(""); setCategory(""); setQuery(""); setRetryKey((key) => key + 1); }

  return (
    <main className="page-frame">
      <header className="mb-5 flex items-start gap-3 sm:mb-7 sm:gap-4">
        <span className="icon-tile mt-0.5 size-10 sm:size-12"><Icon name="browse" size={23} /></span>
        <div><h1 className="page-title">Browse items</h1><p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">Explore active reports from the community.</p></div>
      </header>
      <section aria-label="Browse filters" className="surface p-3.5 sm:p-4">
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="col-span-2 min-w-0 text-xs font-semibold text-slate-700 md:col-span-1">Search items
            <span className="relative mt-1 block">
              <Icon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" name="search" size={17} />
              <input className="field pl-9" onChange={(event) => setQuery(event.target.value)} placeholder="Title, description, or location" type="search" value={query} />
            </span>
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-700">Type<select className="field mt-1 font-normal" onChange={(event) => { setIsLoading(true); setType(event.target.value); }} value={type}><option value="">All items</option><option value="LOST">Lost</option><option value="FOUND">Found</option></select></label>
          <label className="min-w-0 text-xs font-semibold text-slate-700">Category<input className="field mt-1 font-normal" onChange={(event) => { setIsLoading(true); setCategory(event.target.value); }} placeholder="e.g. Electronics" value={category} /></label>
        </div>
        {hasFilters && <button className="mt-3 text-sm font-semibold text-indigo-700 hover:underline" onClick={clearFilters} type="button">Clear filters</button>}
      </section>
      {error && <div className="feedback-entry mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert"><p>{error}</p><button className="font-semibold underline" onClick={() => { setIsLoading(true); setRetryKey((key) => key + 1); }} type="button">Retry</button></div>}
      {isLoading && <ResultSkeleton label="Loading active reports…" />}
      {!isLoading && !error && visibleItems.length === 0 && (
        <div className="surface empty-entry mt-4 grid justify-items-center gap-2 p-8 text-center">
          <span className="icon-tile"><Icon name="browse" /></span>
          <h2 className="text-base font-bold">No items match these filters</h2>
          <p className="text-sm text-slate-600">Try a different keyword, type, or category.</p>
          {hasFilters && <button className="btn-secondary mt-1" onClick={clearFilters} type="button">Clear filters</button>}
        </div>
      )}
      {!isLoading && !error && visibleItems.length > 0 && (
        <section aria-label="Active items" className="mt-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold tracking-tight">Active reports <span className="text-xs font-medium text-slate-500">({visibleItems.length})</span></h2>
          <div className="result-list grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item, index) => <ItemCard index={index} item={item} key={item?._id || `item-${index}`} />)}
          </div>
        </section>
      )}
    </main>
  );
}

export default BrowsePage;
