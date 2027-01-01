import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Icon from "../components/Icon";
import LocationFields from "../components/LocationFields";
import useLocationCatalog from "../hooks/useLocationCatalog";
import api from "../lib/axios";
import { ITEM_CATEGORIES } from "../constants/itemCategories";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png"];

const initialForm = {
  title: "",
  description: "",
  category: "",
  type: "LOST",
  stateId: "",
  city: "",
  area: "",
  verificationQuestion: "",
};

function PostItemPage({ report, onCancel, onSaved }) {
  const [searchParams] = useSearchParams();
  const locationSource = useLocationCatalog();
  const requestedType = searchParams.get("type");
  const [form, setForm] = useState(() => report
    ? Object.fromEntries(Object.keys(initialForm).map((key) => [key, report[key] ?? ""]))
    : { ...initialForm, type: requestedType === "FOUND" ? "FOUND" : "LOST" });
  const legacyLocation = report && !report.stateId;
  const [keepLocation, setKeepLocation] = useState(Boolean(legacyLocation));
  const [removeImage, setRemoveImage] = useState(false);
  const [aiConfirmed, setAIConfirmed] = useState(false);
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const imageInputRef = useRef(null);
  const displayedPhoto = previewUrl || (!removeImage && report?.imageUrl);

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [previewUrl]);

  function updateField(event) {
    if (["title", "description", "category"].includes(event.target.name)) setAIConfirmed(false);
    setForm((currentForm) => ({ ...currentForm, [event.target.name]: event.target.value }));
  }

  function handleImageChange(event) {
    setAIConfirmed(false);
    const selected = event.target.files?.[0] || null;
    setError("");
    setRemoveImage(false);
    if (selected && (!ALLOWED_IMAGE_TYPES.includes(selected.type) || selected.size === 0 || selected.size > MAX_IMAGE_BYTES)) {
      setImage(null);
      setPreviewUrl("");
      event.target.value = "";
      setError("Choose a JPEG or PNG image no larger than 5 MB.");
      return;
    }
    setImage(selected);
    setPreviewUrl(selected ? URL.createObjectURL(selected) : "");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isLoading) return;
    setError("");
    setSuccess("");

    const requiredFields = [form.title, form.description, form.category, form.type];
    if (!keepLocation) requiredFields.push(form.stateId, form.city, form.area);
    if (requiredFields.some((field) => !field.trim())) {
      setError("Complete all required fields before saving.");
      return;
    }
    if (!ITEM_CATEGORIES.includes(form.category)) {
      setError("Select a valid category.");
      return;
    }
    if (image && (!ALLOWED_IMAGE_TYPES.includes(image.type) || image.size === 0 || image.size > MAX_IMAGE_BYTES)) {
      setError("Choose a JPEG or PNG image no larger than 5 MB.");
      return;
    }

    const formData = new FormData();
    if (report) {
      const fields = ["title", "description", "category"];
      if (report.type === "FOUND") fields.push("verificationQuestion");
      for (const key of fields) {
        if (form[key].trim() !== (report[key] ?? "")) formData.append(key, form[key].trim());
      }
      const locationKeys = ["stateId", "city", "area"];
      if (!keepLocation && locationKeys.some((key) => form[key].trim() !== report[key])) {
        for (const key of locationKeys) formData.append(key, form[key].trim());
      }
      if (removeImage) formData.append("removeImage", "true");
      if (!image && !Array.from(formData.keys()).length) {
        setError("Make a change before saving, or cancel to return to My Items.");
        return;
      }
      formData.append("revision", String(report.editRevision ?? 0));
    } else {
      Object.entries(form).forEach(([field, value]) => {
        if (value.trim() || field !== "verificationQuestion") formData.append(field, value);
      });
    }
    if (image) {
      formData.append("image", image);
    }

    formData.append("aiConfirmed", String(aiConfirmed));
    setIsLoading(true);

    try {
      if (report) {
        const { data } = await api.patch(`/items/${report._id}`, formData, { timeout: 180000 });
        if (!data?.success) throw new Error("Unconfirmed edit.");
        onSaved(data.message || "Report updated successfully.");
        return;
      }
      const response = await api.post("/items", formData, { timeout: 180000 });
      if (!response.data?.success || !response.data.item?._id) throw new Error("Unconfirmed report.");
      setAIConfirmed(false);
      setForm({ ...initialForm, type: requestedType === "FOUND" ? "FOUND" : "LOST" });
      setImage(null);
      setPreviewUrl("");
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
      setSuccess(response.data?.message || "Item posted successfully.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not confirm the save. Check My Items before retrying.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="page-frame max-w-4xl">
      <header className="mb-5 flex items-start gap-3 sm:mb-6">
        <span className="icon-tile mt-0.5" data-tone={form.type === "FOUND" ? "success" : "amber"}><Icon name={form.type === "FOUND" ? "found" : "lost"} /></span>
        <div>
          <h1 className="page-title">{report ? "Edit report" : form.type === "FOUND" ? "Report a found item" : "Report a lost item"}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{report ? "Update the details of your active report. Its type stays the same." : "Include details that someone else would recognize."}</p>
        </div>
      </header>
      <form className="surface p-4 sm:p-6" onSubmit={handleSubmit}>
        <fieldset className="min-w-0" disabled={isLoading}>
          {success && <p className="feedback-entry mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700" role="status">{success}</p>}

          <label className="block text-sm font-medium text-slate-700" htmlFor="item-title">Title</label>
          <input className="field mt-1" id="item-title" maxLength={report ? 200 : undefined} name="title" onChange={updateField} value={form.title} />

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-description">Description</label>
          <textarea className="field mt-1" id="item-description" maxLength={report ? 5000 : undefined} name="description" onChange={updateField} rows="4" value={form.description} />

          <div className="grid gap-x-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-category">Category</label>
              <select className="field mt-1" id="item-category" name="category" onChange={updateField} required value={form.category}>
                <option value="">Select a category</option>
                {ITEM_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-type">Type</label>
              <select className="field mt-1 disabled:cursor-not-allowed disabled:bg-workspace" disabled={Boolean(report)} id="item-type" name="type" onChange={updateField} value={form.type}>
                <option value="LOST">Lost</option>
                <option value="FOUND">Found</option>
              </select>
            </div>
          </div>

          <fieldset className="mt-5 border-t border-slate-200 pt-3">
            <legend className="pr-2 text-sm font-semibold text-slate-900">Location</legend>
            {legacyLocation && (
              <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
                <input checked={keepLocation} onChange={(event) => setKeepLocation(event.target.checked)} type="checkbox" />
                Keep existing location ({report.location})
              </label>
            )}
            {!keepLocation && (
              <>
                <LocationFields
                  onChange={({ stateId, city }) => setForm((current) => ({ ...current, stateId, city }))}
                  required
                  source={locationSource}
                  value={form}
                />
                <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="item-area">Area or landmark</label>
                <input className="field mt-1" id="item-area" maxLength={120} name="area" onChange={updateField} placeholder="e.g. Main library entrance" required value={form.area} />
              </>
            )}
            <label className="mt-5 flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={aiConfirmed} onChange={(event) => setAIConfirmed(event.target.checked)} />
            Use Gemini for matching and automatic categorization on creation. I confirm the title, description and any new photo contain only item details, with no people, IDs or private information. Optional.
          </label>
        </fieldset>

          {(!report || report.type === "FOUND") && (
            <>
              <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-verification-question">Verification question <span className="font-normal text-slate-500">(optional)</span></label>
              <input className="field mt-1" id="item-verification-question" maxLength={report ? 500 : undefined} name="verificationQuestion" onChange={updateField} value={form.verificationQuestion} />
              {report && <p className="mt-1 text-xs text-slate-600">Ask about a detail only the owner would know. Claimants supply their own answers.</p>}
            </>
          )}

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-image">{report?.imageUrl ? "Replace photo" : "Image"} <span className="font-normal text-slate-500">(optional)</span></label>
          <input accept="image/jpeg,image/png" className="mt-1 block w-full min-w-0 rounded-lg border border-dashed border-slate-300 bg-workspace p-2.5 text-sm text-slate-600" id="item-image" onChange={handleImageChange} ref={imageInputRef} type="file" />
          <p className="mt-1 text-xs text-slate-500">JPEG or PNG, up to 5 MB.</p>
          {displayedPhoto && (
            <figure className="upload-preview mt-4 max-w-xs" key={displayedPhoto}>
              <img alt={image ? "Selected report image preview" : "Current report photo"} className="h-40 w-full rounded-lg border border-slate-200 bg-workspace object-contain" src={displayedPhoto} />
              <figcaption className="mt-2 break-all text-xs text-slate-600">{image?.name || "Current photo"}</figcaption>
            </figure>
          )}
          {report && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {image && <button className="btn-secondary" onClick={() => {
                setImage(null);
                setPreviewUrl("");
                imageInputRef.current.value = "";
              }} type="button">Discard selection</button>}
              {report.imageUrl && !image && (
                <>
                  {removeImage && <span role="status">The photo will be removed when you save.</span>}
                  <button className="btn-secondary" onClick={() => setRemoveImage(!removeImage)} type="button">{removeImage ? "Keep photo" : "Remove photo"}</button>
                </>
              )}
            </div>
          )}
        </fieldset>
        {error && <p className="feedback-entry mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn-primary w-full sm:w-auto disabled:cursor-not-allowed disabled:opacity-60" disabled={isLoading || (!keepLocation && !locationSource.catalog)} type="submit">
            {report ? (isLoading ? "Saving…" : "Save Changes") : (isLoading ? "Posting item..." : "Post item")}
          </button>
          {report && <button className="btn-secondary w-full sm:w-auto" disabled={isLoading} onClick={onCancel} type="button">Cancel</button>}
        </div>
      </form>
    </main>
  );
}

export default PostItemPage;
