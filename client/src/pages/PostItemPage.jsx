import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../lib/axios";
import { ITEM_CATEGORIES } from "../constants/itemCategories";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png"];

const initialForm = {
  title: "",
  description: "",
  category: "",
  type: "LOST",
  location: "",
  verificationQuestion: "",
};

function PostItemPage() {
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get("type");
  const [form, setForm] = useState(() => ({ ...initialForm, type: requestedType === "FOUND" ? "FOUND" : "LOST" }));
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const imageInputRef = useRef(null);

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [previewUrl]);

  function updateField(event) {
    setForm((currentForm) => ({ ...currentForm, [event.target.name]: event.target.value }));
  }

  function handleImageChange(event) {
    const selected = event.target.files?.[0] || null;
    setError("");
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
    setError("");
    setSuccess("");

    const requiredFields = [form.title, form.description, form.category, form.type, form.location];
    if (requiredFields.some((field) => !field.trim())) {
      setError("Title, description, category, type, and location are required.");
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
    Object.entries(form).forEach(([field, value]) => {
      if (value.trim() || field !== "verificationQuestion") {
        formData.append(field, value);
      }
    });
    if (image) {
      formData.append("image", image);
    }

    setIsLoading(true);

    try {
      const response = await api.post("/items", formData);
      setForm({ ...initialForm, type: requestedType === "FOUND" ? "FOUND" : "LOST" });
      setImage(null);
      setPreviewUrl("");
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
      setSuccess(response.data?.message || "Item posted successfully.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to post item. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-6 border-b border-slate-200 pb-5">
        <p className="product-label">Item report</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{form.type === "FOUND" ? "Report a found item" : "Report a lost item"}</h1>
        <p className="mt-2 text-sm text-slate-600">Include details that someone else would recognize.</p>
      </header>
      <form className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" onSubmit={handleSubmit}>
        {error && <p className="mt-4 rounded bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
        {success && <p className="feedback-entry mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700" role="status">{success}</p>}

        <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="item-title">Title</label>
        <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-title" name="title" onChange={updateField} value={form.title} />

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-description">Description</label>
        <textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-description" name="description" onChange={updateField} rows="4" value={form.description} />

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-category">Category</label>
        <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-category" name="category" onChange={updateField} required value={form.category}><option value="">Select a category</option>{ITEM_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select>

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-type">Type</label>
        <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-type" name="type" onChange={updateField} value={form.type}>
          <option value="LOST">Lost</option>
          <option value="FOUND">Found</option>
        </select>

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-location">Location</label>
        <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-location" name="location" onChange={updateField} value={form.location} />

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-verification-question">Verification question <span className="font-normal text-slate-500">(optional)</span></label>
        <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" id="item-verification-question" name="verificationQuestion" onChange={updateField} value={form.verificationQuestion} />

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="item-image">Image <span className="font-normal text-slate-500">(optional)</span></label>
        <input accept="image/jpeg,image/png" className="mt-1 block w-full text-sm text-slate-600" id="item-image" onChange={handleImageChange} ref={imageInputRef} type="file" />
        <p className="mt-1 text-xs text-slate-500">JPEG or PNG, up to 5 MB.</p>
        {previewUrl && (
          <figure className="upload-preview mt-4 max-w-xs" key={previewUrl}>
            <img alt="Selected report image preview" className="h-40 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain" src={previewUrl} />
            <figcaption className="mt-2 break-all text-xs text-slate-600">{image?.name}</figcaption>
          </figure>
        )}

        <button className="btn-primary mt-6 w-full sm:w-auto disabled:cursor-not-allowed disabled:opacity-60" disabled={isLoading} type="submit">
          {isLoading ? "Posting item..." : "Post item"}
        </button>
      </form>
    </main>
  );
}

export default PostItemPage;
