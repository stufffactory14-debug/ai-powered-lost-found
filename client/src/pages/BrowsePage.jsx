import { useEffect, useState } from "react";
import BrowsingLocation from "../components/BrowsingLocation";
import ResultSkeleton from "../components/ResultSkeleton";
import ItemCard from "../components/ItemCard";
import Icon from "../components/Icon";
import api from "../lib/axios";
import { ALL_LOCATIONS, getPreferredLocation, locationParams, savePreferredLocation } from "../utils/preferredLocation";

const EMPTY_FILTERS = { type: "", category: "", q: "" };

export default function BrowsePage() {
  const [location, setLocation] = useState(getPreferredLocation);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [pages, setPages] = useState([null]);
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const cursor = pages.at(-1);

  useEffect(() => {
    const request = new AbortController();
    api.get("/items", {
      params: {
        ...locationParams(location),
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
        ...(cursor ? { cursor } : {}),
      },
      signal: request.signal,
    })
      .then(({ data }) => {
        if (request.signal.aborted) return;
        if (!Array.isArray(data?.items) || !data.pagination) throw new Error("Invalid item response.");
        setItems(data.items);
        setNextCursor(data.pagination.nextCursor || null);
      })
      .catch((requestError) => {
        if (!request.signal.aborted) {
          setItems([]);
          setNextCursor(null);
          setError(requestError.response?.data?.message || "Items are unavailable right now.");
        }
      })
      .finally(() => { if (!request.signal.aborted) setIsLoading(false); });
    return () => request.abort();
  }, [location, filters, cursor, retryKey]);

  function startLoading() {
    setError("");
    setIsLoading(true);
  }

  function changeLocation(value) {
    startLoading();
    setPages([null]);
    setLocation(value);
    savePreferredLocation(value);
    setRetryKey((key) => key + 1);
  }

  function updateFilters(value) {
    startLoading();
    setPages([null]);
    setFilters(value);
    setRetryKey((key) => key + 1);
  }

  function updateDraft({ target }) {
    setDraft((value) => ({ ...value, [target.name]: target.value }));
  }

  function movePage(forward) {
    startLoading();
    setPages((current) => forward ? [...current, nextCursor] : current.slice(0, -1));
  }

  const hasFilters = [draft, filters].some((value) => Object.values(value).some(Boolean));

  return (
    <main className="page-frame">
      <header className="mb-5 flex items-start gap-3 sm:mb-7 sm:gap-4">
        <span className="icon-tile mt-0.5 size-10 sm:size-12"><Icon name="browse" size={23} /></span>
        <div><h1 className="page-title">Browse items</h1><p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">Explore active reports from the community.</p></div>
      </header>
      <BrowsingLocation onChange={changeLocation} value={location} />
      <form aria-label="Browse filters" className="surface p-3.5 sm:p-4" onSubmit={(event) => {
        event.preventDefault();
        updateFilters({ type: draft.type, category: draft.category.trim(), q: draft.q.trim() });
      }}>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="col-span-2 min-w-0 text-xs font-semibold text-slate-700 md:col-span-1">Search items
            <span className="relative mt-1 block">
              <Icon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" name="search" size={17} />
              <input className="field pl-9" maxLength={100} name="q" onChange={updateDraft} placeholder="Title, description, or location" type="search" value={draft.q} />
            </span>
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-700">Type<select className="field mt-1 font-normal" name="type" onChange={updateDraft} value={draft.type}><option value="">All items</option><option value="LOST">Lost</option><option value="FOUND">Found</option></select></label>
          <label className="min-w-0 text-xs font-semibold text-slate-700">Category<input className="field mt-1 font-normal" name="category" onChange={updateDraft} placeholder="e.g. Electronics" value={draft.category} /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-primary" type="submit">Apply filters</button>
          {hasFilters && <button className="btn-secondary" onClick={() => { setDraft(EMPTY_FILTERS); updateFilters(EMPTY_FILTERS); }} type="button">Clear item filters</button>}
        </div>
      </form>
      {error && <div className="feedback-entry mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert"><p>{error}</p><button className="font-semibold underline" onClick={() => { startLoading(); setRetryKey((key) => key + 1); }} type="button">Retry</button></div>}
      {isLoading && <ResultSkeleton label="Loading active reports…" />}
      {!isLoading && !error && items.length === 0 && (
        <div className="surface empty-entry mt-4 grid justify-items-center gap-2 p-8 text-center">
          <span className="icon-tile"><Icon name="browse" /></span>
          <h2 className="text-base font-bold">No active reports found</h2>
          <p className="text-sm text-slate-600">Try different filters or browse All Locations.</p>
          {location.stateId && <button className="btn-secondary mt-1" onClick={() => changeLocation(ALL_LOCATIONS)} type="button">Browse All Locations</button>}
        </div>
      )}
      {!isLoading && !error && items.length > 0 && (
        <section aria-label="Active items" className="mt-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold tracking-tight">Active reports <span className="text-xs font-medium text-slate-500">({items.length} shown)</span></h2>
          <div className="result-list grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item, index) => <ItemCard index={index} item={item} key={item?._id || `item-${index}`} />)}
          </div>
        </section>
      )}
      {!error && (pages.length > 1 || nextCursor) && (
        <nav aria-label="Browse pages" className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button className="btn-secondary disabled:opacity-55" disabled={isLoading || pages.length < 2} onClick={() => movePage(false)} type="button"><Icon name="back" size={16} /> Previous</button>
          <span className="text-sm font-medium text-slate-700" aria-live="polite">Page {pages.length}</span>
          <button className="btn-secondary disabled:opacity-55" disabled={isLoading || !nextCursor} onClick={() => movePage(true)} type="button">Next <Icon name="arrow" size={16} /></button>
        </nav>
      )}
    </main>
  );
}
