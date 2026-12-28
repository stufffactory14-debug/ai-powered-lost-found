import { useState } from "react";
import { Link } from "react-router-dom";

export default function ItemCard({ item }) {
  const [failedImage, setFailedImage] = useState("");
  const value = item && typeof item === "object" ? item : {};
  const title = typeof value.title === "string" && value.title.trim() ? value.title : "Untitled item";
  const type = ["LOST", "FOUND"].includes(value.type) ? value.type : null;
  const hasImage = typeof value.imageUrl === "string" && value.imageUrl && failedImage !== value.imageUrl;
  return (
    <article className="item-card flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-md">
      <div className={`flex items-center justify-center overflow-hidden border-b border-slate-100 bg-slate-100 ${hasImage ? "aspect-[4/3]" : "aspect-[2/1]"}`}>
        {hasImage ? <img alt={title} className="item-card-image h-full w-full object-contain" loading="lazy" onError={() => setFailedImage(value.imageUrl)} src={value.imageUrl} /> : <p className="text-sm text-slate-500">No image available</p>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3"><h2 className="break-words text-lg font-semibold leading-6 text-slate-900">{title}</h2>{type ? <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${type === "LOST" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>{type}</span> : <span className="text-xs text-slate-500">Type unavailable</span>}</div>
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{typeof value.description === "string" && value.description ? value.description : "No description provided."}</p>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-sm">{[["Category", value.category], ["Location", value.location], ["Status", typeof value.status === "string" ? value.status.replaceAll("_", " ") : null]].map(([label, content]) => <div className="min-w-0" key={label}><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-1 break-words text-slate-800">{content || "Unavailable"}</dd></div>)}</dl>
        {value._id && <Link className="item-card-link mt-5 inline-flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50" to={`/items/${value._id}`}>View details <span aria-hidden="true">→</span></Link>}
      </div>
    </article>
  );
}
