import { useRef, useState } from "react";
import SearchProgress from "../components/SearchProgress";
import ItemCard from "../components/ItemCard";
import { useSearchParams } from "react-router-dom";
import api from "../lib/axios";
import FindMatchPage from "./FindMatchPage";

const SEARCH_LIMIT = 5;
const SEARCH_TABS = [{ id: "text", label: "Search by description" }, { id: "image", label: "Find match by image" }];
const SUGGESTIONS = ["Black wallet near library", "Blue backpack", "Silver water bottle"];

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

  function selectTab(id) {
    setSearchParams(id === "image" ? { tab: "image" } : {});
  }

  function handleTabKey(event) {
    const adjacent = activeTab === "text" ? "image" : "text";
    const navigation = { ArrowLeft: adjacent, ArrowRight: adjacent, Home: "text", End: "image" };
    const next = navigation[event.key];
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    document.getElementById(`${next}-search-tab`)?.focus();
  }

  function handleSubmit(event) {
    event.preventDefault();
    runSearch(query);
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8"><div className="mx-auto max-w-6xl"><header className="rounded-xl bg-[#112c24] px-6 py-9 text-white sm:px-9"><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Find a lost or found item</h1><p className="mt-3 max-w-2xl text-slate-300">Describe an item or upload a photo to discover possible matches in community reports.</p></header><div aria-label="Search method" className="mt-6 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm" role="tablist">
    {SEARCH_TABS.map(({ id, label }) => {
      const selected = activeTab === id;
      return (
        <button
          aria-controls={`${id}-search-panel`}
          aria-selected={selected}
          className={`search-tab rounded-xl px-3 py-3 text-sm font-semibold sm:text-base ${selected ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
          id={`${id}-search-tab`}
          key={id}
          onClick={() => selectTab(id)}
          onKeyDown={handleTabKey}
          role="tab"
          tabIndex={selected ? 0 : -1}
          type="button"
        >{label}</button>
      );
    })}
    </div>
    <div aria-labelledby="text-search-tab" className={activeTab === "text" ? "search-panel" : ""} hidden={activeTab !== "text"} id="text-search-panel" role="tabpanel"><section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"><h2 className="text-xl font-bold text-slate-900">Describe the item</h2><p className="mt-1 text-sm text-slate-600">Include color, location or distinctive features.</p><form className="mt-5 flex flex-col gap-3 sm:flex-row" onSubmit={handleSubmit}><label className="sr-only" htmlFor="search-query">Item description</label><input className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" id="search-query" onChange={(event) => setQuery(event.target.value)} placeholder="e.g. black wallet near library" type="search" value={query} /><button className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300" disabled={isLoading || !query.trim()} type="submit">{isLoading ? "Searching…" : "Search items"}</button></form><div className="mt-5 flex flex-wrap items-center gap-2"><span className="text-sm text-slate-500">Try an example</span>{SUGGESTIONS.map((suggestion) => <button className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50" disabled={isLoading} key={suggestion} onClick={() => runSearch(suggestion)} type="button">{suggestion}</button>)}</div></section>{error && <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800" role="alert"><p className="font-semibold">Search could not be completed</p><p className="mt-1 text-sm">{error}</p><button className="mt-2 font-semibold underline" onClick={() => runSearch(query)} type="button">Try again</button></div>}{isLoading && <SearchProgress>Finding semantically related reports…</SearchProgress>}{!isLoading && hasSearched && !error && items.length === 0 && <div className="empty-entry mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><h2 className="text-lg font-semibold text-slate-900">No possible matches found</h2><p className="mt-2 text-sm text-slate-600">Try adding more identifying details to your description.</p></div>}{!isLoading && items.length > 0 && <section aria-label="Semantic search results" className="mt-8"><h2 className="mb-4 text-2xl font-bold text-slate-900">Possible matches <span className="text-sm font-medium text-slate-500">({items.length})</span></h2><div className="result-list grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{items.map((item, index) => <ItemCard item={item} key={item?._id || `search-result-${index}`} />)}</div></section>}</div>
    <div aria-labelledby="image-search-tab" className="search-panel" hidden={activeTab !== "image"} id="image-search-panel" role="tabpanel">
      {activeTab === "image" && <FindMatchPage ItemCard={ItemCard} />}
    </div></div></main>;
}

export default SearchPage;
