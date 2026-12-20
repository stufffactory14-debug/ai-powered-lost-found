import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import api from "../lib/axios";
import FindMatchPage from "./FindMatchPage";

const SEARCH_LIMIT = 5;
const SUGGESTIONS = ["Black wallet near library", "Blue backpack", "Silver water bottle"];

function ResultImage({ item, title }) {
  const [failed, setFailed] = useState(false);
  if (!item?.imageUrl || failed) return <div className="flex h-48 items-center justify-center bg-slate-100 text-sm text-slate-400">No image available</div>;
  return <img alt={title} className="h-48 w-full object-cover transition duration-300 group-hover:scale-[1.02]" onError={() => setFailed(true)} src={item.imageUrl} />;
}

function ItemCard({ item }) {
  const safeItem = item && typeof item === "object" ? item : {};
  const title = typeof safeItem.title === "string" && safeItem.title.trim() ? safeItem.title : "Untitled item";
  const description = typeof safeItem.description === "string" && safeItem.description.trim() ? safeItem.description : "No description provided.";
  const type = safeItem.type === "FOUND" || safeItem.type === "LOST" ? safeItem.type : null;
  return <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg"><ResultImage item={safeItem} title={title} /><div className="p-5"><div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold text-slate-900">{title}</h2>{type && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${type === "LOST" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{type}</span>}</div><p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{description}</p><dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm"><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Category</dt><dd className="mt-1 text-slate-700">{safeItem.category || "Unavailable"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Location</dt><dd className="mt-1 text-slate-700">{safeItem.location || "Unavailable"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Status</dt><dd className="mt-1 text-slate-700">{safeItem.status || "Unavailable"}</dd></div></dl>{safeItem._id && <Link className="mt-5 inline-flex text-sm font-semibold text-indigo-700 hover:text-indigo-900" to={`/items/${safeItem._id}`}>View item details <span aria-hidden="true" className="ml-1">→</span></Link>}</div></article>;
}

function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "image" ? "image" : "text";
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const latestRequestRef = useRef(0);

  async function runSearch(rawQuery) {
    const trimmedQuery = rawQuery.trim();
    if (!trimmedQuery || isLoading) return;
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    setQuery(trimmedQuery);
    setError("");
    setItems([]);
    setHasSearched(true);
    setIsLoading(true);
    try {
      const response = await api.get("/items/search", { params: { q: trimmedQuery, limit: SEARCH_LIMIT } });
      const responseItems = response?.data?.items;
      if (!Array.isArray(responseItems)) throw new Error("Unexpected search response");
      if (requestId === latestRequestRef.current) setItems(responseItems);
    } catch (requestError) {
      if (requestId === latestRequestRef.current) {
        setItems([]);
        setError(requestError.response?.data?.message || "Search is unavailable right now. Please try again.");
      }
    } finally {
      if (requestId === latestRequestRef.current) setIsLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    runSearch(query);
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8"><div className="mx-auto max-w-6xl"><header className="rounded-3xl bg-[#101a36] px-6 py-9 text-white shadow-lg sm:px-10"><span className="rounded-full border border-indigo-300/30 bg-indigo-400/15 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-indigo-200">AI-powered discovery</span><h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">Find a lost or found item</h1><p className="mt-3 max-w-2xl text-slate-300">Describe an item or upload a photo to discover possible matches in community reports.</p></header><div aria-label="Search method" className="mt-6 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm" role="tablist"><button aria-controls="text-search-panel" aria-selected={activeTab === "text"} className={`rounded-xl px-3 py-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:text-base ${activeTab === "text" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} id="text-search-tab" onClick={() => setSearchParams({})} role="tab" type="button">Search by description</button><button aria-controls="image-search-panel" aria-selected={activeTab === "image"} className={`rounded-xl px-3 py-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:text-base ${activeTab === "image" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} id="image-search-tab" onClick={() => setSearchParams({ tab: "image" })} role="tab" type="button">Find match by image</button></div><div aria-labelledby={`${activeTab}-search-tab`} id={`${activeTab}-search-panel`} role="tabpanel">{activeTab === "image" ? <FindMatchPage ItemCard={ItemCard} /> : <><section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"><h2 className="text-xl font-bold text-slate-900">Describe the item</h2><p className="mt-1 text-sm text-slate-600">Include color, location or distinctive features.</p><form className="mt-5 flex flex-col gap-3 sm:flex-row" onSubmit={handleSubmit}><label className="sr-only" htmlFor="search-query">Item description</label><input className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" id="search-query" onChange={(event) => setQuery(event.target.value)} placeholder="e.g. black wallet near library" type="search" value={query} /><button className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300" disabled={isLoading || !query.trim()} type="submit">{isLoading ? "Searching…" : "Search items"}</button></form><div className="mt-5 flex flex-wrap items-center gap-2"><span className="text-sm text-slate-500">Try an example</span>{SUGGESTIONS.map((suggestion) => <button className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50" disabled={isLoading} key={suggestion} onClick={() => runSearch(suggestion)} type="button">{suggestion}</button>)}</div></section>{error && <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800" role="alert"><p className="font-semibold">Search could not be completed</p><p className="mt-1 text-sm">{error}</p><button className="mt-2 font-semibold underline" onClick={() => runSearch(query)} type="button">Try again</button></div>}{isLoading && <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600" role="status">Finding semantically related reports…</div>}{!isLoading && hasSearched && !error && items.length === 0 && <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><h2 className="text-lg font-semibold text-slate-900">No possible matches found</h2><p className="mt-2 text-sm text-slate-600">Try adding more identifying details to your description.</p></div>}{!isLoading && items.length > 0 && <section aria-label="Semantic search results" className="mt-8"><h2 className="mb-4 text-2xl font-bold text-slate-900">Possible matches <span className="text-sm font-medium text-slate-500">({items.length})</span></h2><div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{items.map((item, index) => <ItemCard item={item} key={item?._id || `search-result-${index}`} />)}</div></section>}</>}</div></div></main>;
}

export default SearchPage;
