import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import SearchProgress from "../components/SearchProgress";
import api from "../lib/axios";
import { ALL_LOCATIONS, locationKey, locationParams } from "../utils/preferredLocation";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png"];

function MatchCard({ item }) {
  const safeItem = item && typeof item === "object" ? item : {};
  const title = typeof safeItem.title === "string" ? safeItem.title : "Untitled item";
  const description = typeof safeItem.description === "string"
    ? safeItem.description
    : "No description provided.";
  const typeClass = safeItem.type === "LOST"
    ? "bg-amber-100 text-amber-800"
    : "bg-emerald-100 text-emerald-800";

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200 bg-panel shadow-sm">
      {typeof safeItem.imageUrl === "string" && safeItem.imageUrl.trim() && (
        <img alt={title} className="h-52 w-full object-cover" src={safeItem.imageUrl} />
      )}
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Possible Match</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{title}</h2>
          </div>
          {safeItem.type && (
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${typeClass}`}>
              {safeItem.type}
            </span>
          )}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
        <dl className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
          {typeof safeItem.category === "string" && (
            <div><dt className="font-medium text-slate-800">Category</dt><dd>{safeItem.category}</dd></div>
          )}
          {typeof safeItem.location === "string" && (
            <div><dt className="font-medium text-slate-800">Location</dt><dd>{safeItem.location}</dd></div>
          )}
          {typeof safeItem.status === "string" && (
            <div><dt className="font-medium text-slate-800">Status</dt><dd>{safeItem.status}</dd></div>
          )}
        </dl>
      </div>
    </article>
  );
}

function FindMatchPage({ ItemCard = MatchCard, location = ALL_LOCATIONS, onSearchAllLocations, onTextSearch }) {
  const reduced = useReducedMotion();
  const fileInputRef = useRef(null);
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []);
  const [aiConfirmed, setAIConfirmed] = useState(false);
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [items, setItems] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [resultScope, setResultScope] = useState(locationKey(location));
  const visibleScope = resultScope === locationKey(location);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleImageChange(event) {
    setAIConfirmed(false);
    const selectedImage = event.target.files?.[0] || null;
    current.current?.abort();
    setIsLoading(false);
    setError("");
    setItems([]);
    setHasSearched(false);
    setResultScope(locationKey(location));

    if (!selectedImage) {
      setImage(null);
      setPreviewUrl("");
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(selectedImage.type)) {
      setImage(null);
      setPreviewUrl("");
      event.target.value = "";
      setError("Please choose a JPEG or PNG image.");
      return;
    }
    if (selectedImage.size > MAX_IMAGE_BYTES) {
      setImage(null);
      setPreviewUrl("");
      event.target.value = "";
      setError("Image must be 5 MB or smaller.");
      return;
    }
    setImage(selectedImage);
    setPreviewUrl(URL.createObjectURL(selectedImage));
  }

  function removeImage() {
    setAIConfirmed(false);
    current.current?.abort();
    setIsLoading(false);
    setImage(null);
    setPreviewUrl("");
    setItems([]);
    setHasSearched(false);
    setError("");
    setResultScope(locationKey(location));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function runImageSearch(scope = location) {
    const requestScope = locationKey(scope);
    if (!aiConfirmed || !image || (isLoading && resultScope === requestScope)) {
      if (!image) setError("Select a JPEG or PNG image before finding matches.");
      return;
    }

    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    setResultScope(requestScope);
    setError("");
    setItems([]);
    setHasSearched(true);
    setIsLoading(true);
    const formData = new FormData();
    formData.append("image", image);
    formData.append("aiConfirmed", "true");

    try {
      const response = await api.post("/items/search/image", formData, {
        params: { limit: 5, ...locationParams(scope) }, signal: request.signal, timeout: 75000,
      });
      const responseItems = response?.data?.items;
      if (!Array.isArray(responseItems)) throw new Error("Unexpected image search response");
      if (!request.signal.aborted) setItems(responseItems);
    } catch (requestError) {
      if (!request.signal.aborted) {
        setItems([]);
        setError(!requestError.response
          ? "Photo matching is temporarily unavailable. Your photo is still selected. Try again in a moment."
          : requestError.response.data?.message || "Could not search this photo. Please try again.");
      }
    } finally {
      if (!request.signal.aborted) setIsLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    runImageSearch();
  }

  function searchAllLocations() {
    onSearchAllLocations();
    runImageSearch(ALL_LOCATIONS);
  }

  const feedbackMotion = {
    initial: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0 },
    transition: { duration: reduced ? 0 : .24 },
  };

  return (
    <div className="p-4 sm:p-6">
      <section>
        <h2 className="text-lg font-bold tracking-tight">Find a match by image</h2>
        <p className="mt-1 text-sm text-slate-600">Upload a clear photo to find visually similar items.</p>
        <form className="mt-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-slate-700" htmlFor="match-image">Image</label>
          <input
            accept="image/jpeg,image/png"
            className="mt-2 block w-full rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-semibold file:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            id="match-image"
            onChange={handleImageChange}
            ref={fileInputRef}
            type="file"
          />
          <p className="mt-2 text-xs text-slate-500">JPEG or PNG, up to 5 MB.</p>

          {previewUrl && (
            <div className="upload-preview mt-5 max-w-md" key={previewUrl}>
              <img alt="Selected image preview" className="h-48 w-full rounded-xl border border-slate-200 bg-workspace object-contain" src={previewUrl} />
              <button className="mt-3 rounded border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700" onClick={removeImage} type="button">
                Remove image
              </button>
            </div>
          )}

          {image && <label className="mt-4 flex items-start gap-2 text-sm text-slate-600">
            <input className="mt-1" type="checkbox" checked={aiConfirmed} disabled={isLoading} onChange={(event) => setAIConfirmed(event.target.checked)} />
            Send this object photo to Gemini. I confirm there are no people, IDs, screens with personal information or other private details.
          </label>}
          <AnimatePresence initial={false} mode="popLayout">{visibleScope && error && <motion.p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert" {...feedbackMotion}>
            {error} {onTextSearch && <button type="button" className="font-semibold underline" onClick={onTextSearch}>Search by description</button>}
          </motion.p>}</AnimatePresence>
          <button className="btn-primary mt-4 w-full sm:w-auto" disabled={(visibleScope && isLoading) || !image || !aiConfirmed} type="submit">
            {visibleScope && isLoading ? "Finding matches..." : "Find matches"}
          </button>
        </form>
      </section>

      <AnimatePresence initial={false} mode="popLayout">
      {visibleScope && isLoading && <motion.div className="pointer-events-none" key="loading" {...feedbackMotion}><SearchProgress>Comparing your image with active reports…</SearchProgress></motion.div>}
      {visibleScope && !isLoading && hasSearched && !error && items.length === 0 && (
        <motion.p className="pointer-events-none mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600" key="empty" {...feedbackMotion}>No possible matches found. Try another image.</motion.p>
      )}
      {visibleScope && !isLoading && items.length > 0 && (
        <motion.section aria-label="Possible image matches" className="mt-5" key="results" {...feedbackMotion}>
          <h2 className="mb-3 text-lg font-bold tracking-tight">Possible matches <span className="text-sm font-medium text-slate-500">({items.length})</span></h2>
          <div className="result-list grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item, index) => <ItemCard index={index} item={item} key={item?._id || `image-match-${index}`} />)}
          </div>
        </motion.section>
      )}
      </AnimatePresence>
      {visibleScope && location.stateId && hasSearched && !isLoading && !error && onSearchAllLocations && (
        <button className="btn-secondary mt-3" onClick={searchAllLocations} type="button">Search All Locations</button>
      )}
    </div>
  );
}

export default FindMatchPage;
