import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Icon from "../components/Icon";
import BrowsingLocation from "../components/BrowsingLocation";
import SearchProgress from "../components/SearchProgress";
import ItemCard from "../components/ItemCard";
import { useSearchParams } from "react-router-dom";
import api from "../lib/axios";
import { ALL_LOCATIONS, getPreferredLocation, locationKey, locationParams, savePreferredLocation } from "../utils/preferredLocation";
import FindMatchPage from "./FindMatchPage";

const SEARCH_LIMIT = 5;
const SEARCH_TABS = [{ id: "text", label: "By description" }, { id: "image", label: "By photo" }];
const SUGGESTIONS = ["Black wallet near library", "Blue backpack", "Silver water bottle"];

function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "image" ? "image" : "text";
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState(getPreferredLocation);
  const [items, setItems] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [lexical, setLexical] = useState(false);
  const [aiConfirmed, setAIConfirmed] = useState(false);
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []);

  function changeSearchScope(value) {
    if (locationKey(value) === locationKey(location)) return;
    current.current?.abort();
    setLexical(false);
    setLocation(value);
    setItems([]);
    setHasSearched(false);
    setIsLoading(false);
    setError("");
  }

  function changeLocation(value) {
    savePreferredLocation(value);
    changeSearchScope(value);
  }

  async function runSearch(rawQuery, scope = location) {
    const trimmedQuery = rawQuery.trim();
    if (!trimmedQuery || isLoading) return;
    const request = new AbortController();
    current.current = request;
    setLexical(false);
    setQuery(trimmedQuery);
    setError("");
    setItems([]);
    setHasSearched(true);
    setIsLoading(true);
    try {
      const response = await api.get("/items/search", {
        params: { q: trimmedQuery, aiConfirmed, limit: SEARCH_LIMIT, ...locationParams(scope) },
        signal: request.signal, timeout: 75000,
      });
      const responseItems = response?.data?.items;
      if (!Array.isArray(responseItems)) throw new Error("Unexpected search response");
      if (!request.signal.aborted) {
        setLexical(response.data.searchMode === "lexical" || response.data.degraded === true);
        setItems(responseItems);
      }
    } catch (requestError) {
      if (!request.signal.aborted) {
        setItems([]);
        setError(requestError.response?.data?.message || "Search is unavailable right now. Please try again.");
      }
    } finally {
      if (!request.signal.aborted) setIsLoading(false);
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

  function searchAllLocations() {
    changeSearchScope(ALL_LOCATIONS);
    runSearch(query, ALL_LOCATIONS);
  }

  const reduced = useReducedMotion();
  const panelMotion = {
    animate: { opacity: 1, y: 0 },
    initial: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 9 },
    exit: { opacity: 0, y: reduced ? 0 : -5 },
    transition: { duration: reduced ? 0 : .26, ease: [.2, .75, .25, 1] },
  };

  return (
    <main className="page-frame">
      <header className="mb-5 flex items-start gap-3 sm:mb-7 sm:gap-4">
        <span className="icon-tile mt-0.5 size-10 sm:size-12"><Icon name="scan" size={23} /></span>
        <div><h1 className="page-title">AI Search</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">Search active reports by description or compare their photos.</p></div>
      </header>
      <BrowsingLocation onChange={changeLocation} value={location} />
      <section aria-label="Item search" className="search-shell surface">
        <div className="flex border-b border-slate-200 bg-workspace p-2.5 sm:px-5 sm:py-3">
          <div aria-label="Search method" className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-workspace p-1 sm:w-auto" role="tablist">
            {SEARCH_TABS.map(({ id, label }) => {
              const selected = activeTab === id;
              return (
                <button
                  aria-controls={`${id}-search-panel`}
                  aria-selected={selected}
                  className={`search-tab flex min-h-10 min-w-0 items-center justify-center gap-2 rounded-md px-2 py-2 text-xs font-semibold leading-4 sm:px-4 sm:text-sm ${selected ? "text-indigo-800" : "text-slate-600 hover:text-indigo-700"}`}
                  id={`${id}-search-tab`}
                  key={id}
                  onClick={() => selectTab(id)}
                  onKeyDown={handleTabKey}
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  type="button"
                >
                  {selected && <motion.span aria-hidden="true" className="search-tab-active" layoutId="search-method" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <Icon className="shrink-0" name={id === "image" ? "photo" : "search"} size={16} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div aria-labelledby="text-search-tab" hidden={activeTab !== "text"} id="text-search-panel" role="tabpanel">
          <motion.div
            animate={activeTab === "text" ? { opacity: 1, y: 0 } : { opacity: 0, y: reduced ? 0 : 8 }}
            className="p-4 sm:p-6" initial={false} transition={panelMotion.transition}
          >
            <h2 className="text-lg font-bold tracking-tight">Describe the item</h2>
            <p className="mt-1 text-sm text-slate-600">Include color, location, or a feature you would recognize.</p>
            <form className="mt-4 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={handleSubmit}>
              <label className="relative block min-w-0">
                <span className="sr-only">Item description</span>
                <Icon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" name="search" size={18} />
                <input className="field pl-10" id="search-query" onChange={(event) => { setQuery(event.target.value); setAIConfirmed(false); }} placeholder="e.g. black wallet near library" type="search" value={query} />
              </label>
              <motion.button className="btn-primary min-h-11" disabled={isLoading || !query.trim()} type="submit" whileTap={reduced ? undefined : { scale: .97 }}>
                {isLoading ? "Searching…" : "Search items"}<Icon name="arrow" size={16} />
              </motion.button>
            </form>
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-600">
              <input className="mt-1" type="checkbox" checked={aiConfirmed} onChange={(event) => setAIConfirmed(event.target.checked)} />
              Use Gemini for this search. I confirm the description contains only non-sensitive item details. Leave unchecked for keyword search.
            </label>
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-slate-600">Try an example</span>
              {SUGGESTIONS.map((suggestion) => <button className="rounded-md border border-slate-200 bg-workspace px-2.5 py-1.5 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50" disabled={isLoading} key={suggestion} onClick={() => runSearch(suggestion)} type="button">{suggestion}</button>)}
            </div>
          </motion.div>
        </div>

        <div aria-labelledby="image-search-tab" hidden={activeTab !== "image"} id="image-search-panel" role="tabpanel">
          <motion.div animate={activeTab === "image" ? { opacity: 1, y: 0 } : { opacity: 0, y: reduced ? 0 : 8 }} initial={false} transition={panelMotion.transition}>
            <FindMatchPage ItemCard={ItemCard} location={location} onSearchAllLocations={() => changeSearchScope(ALL_LOCATIONS)} onTextSearch={() => selectTab("text")} />
          </motion.div>
        </div>
      </section>

      <div hidden={activeTab !== "text"}>
        {lexical && <p role="status" className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Using keyword search with spelling support. AI processing was skipped or unavailable.
        </p>}
        <AnimatePresence initial={false} mode="popLayout">
          {error && (
            <motion.div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800" key="error" role="alert" {...panelMotion}>
              <p className="font-semibold">Search could not be completed</p><p className="mt-1 text-sm">{error}</p><button className="mt-2 text-sm font-semibold underline" onClick={() => runSearch(query)} type="button">Try again</button>
            </motion.div>
          )}
          {isLoading && <motion.div className="pointer-events-none" key="loading" {...panelMotion}><SearchProgress>Searching reports…</SearchProgress></motion.div>}
          {!isLoading && hasSearched && !error && items.length === 0 && (
            <motion.div className="surface pointer-events-none mt-4 grid justify-items-center p-7 text-center sm:p-10" key="empty" {...panelMotion}>
              <span className="icon-tile"><Icon name="search" /></span><h2 className="mt-3 text-lg font-semibold">{lexical ? "No basic text matches" : "No possible matches found"}</h2><p className="mt-1 text-sm text-slate-600">{lexical ? "Try fewer keywords or browse by location." : "Try adding more identifying details to your description."}</p>
            </motion.div>
          )}
          {!isLoading && items.length > 0 && (
            <motion.section aria-label="Search results" className="mt-6" key="results" {...panelMotion}>
              <h2 className="mb-3 text-xl font-bold tracking-tight">Possible matches <span className="ml-1 text-sm font-medium text-slate-500">({items.length})</span></h2>
              <div className="result-list grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((item, index) => <ItemCard item={item} index={index} key={item?._id || `search-result-${index}`} />)}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
        {location.stateId && hasSearched && !isLoading && !error && (
          <button className="btn-secondary mt-3" onClick={searchAllLocations} type="button">Search All Locations</button>
        )}
      </div>
    </main>
  );
}

export default SearchPage;
