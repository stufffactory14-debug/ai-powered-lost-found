import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import Icon from "./Icon";

export default function ItemCard({ item, index = 0, actions }) {
  const [failedImage, setFailedImage] = useState("");
  const reduced = useReducedMotion();
  const value = item && typeof item === "object" ? item : {};
  const title = typeof value.title === "string" && value.title.trim() ? value.title : "Untitled item";
  const type = ["LOST", "FOUND"].includes(value.type) ? value.type : null;
  const hasImage = typeof value.imageUrl === "string" && value.imageUrl && failedImage !== value.imageUrl;
  const status = typeof value.status === "string" ? value.status.replaceAll("_", " ") : "Status unavailable";
  return (
    <motion.article
      animate={{ opacity: 1, y: 0 }} className="item-card flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-panel"
      initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 16 }} layout={reduced ? false : "position"}
      transition={{ duration: reduced ? 0 : .31, delay: reduced ? 0 : Math.min(index, 7) * .045, ease: [.2, .75, .25, 1], layout: { duration: .28 } }}
      whileHover={reduced ? undefined : { y: -4, borderColor: "#93c5fd", transition: { duration: .2 } }}
    >
      <div className="item-card-media relative grid aspect-[2/1] shrink-0 place-items-center overflow-hidden border-b border-slate-200">
        {hasImage ? <img alt={title} className="item-card-image absolute inset-0 h-full w-full object-contain" loading="lazy" onError={() => setFailedImage(value.imageUrl)} src={value.imageUrl} /> : <div className="grid justify-items-center gap-1 text-xs text-slate-600"><Icon name="photo" size={23} />No image available</div>}
        {type && <span className={`absolute top-2.5 left-2.5 rounded-md border px-2 py-1 text-[.66rem] font-bold tracking-wide ${type === "LOST" ? "border-orange-200 bg-orange-50 text-orange-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{type}</span>}
      </div>
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
          <span className="break-all font-medium">{value.category || "Uncategorized"}</span>
          <span aria-hidden="true" className="text-slate-400">·</span><span className="font-medium">{status}</span>
          {!type && <span>Type unavailable</span>}
        </div>
        <h2 className="mt-1.5 break-words text-lg leading-snug font-bold tracking-tight">{title}</h2>
        <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-600" data-description>{typeof value.description === "string" && value.description ? value.description : "No description provided."}</p>
        <p className="mt-3 flex items-start gap-1.5 pb-3 text-xs text-slate-700"><Icon className="shrink-0 text-slate-500" name="pin" size={15} /><span className="min-w-0 break-words">{value.location || "Location unavailable"}</span></p>
        {value._id && <Link className="item-card-link mt-auto flex min-h-9 items-center justify-between gap-2 border-t border-slate-200 pt-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900" to={`/items/${value._id}`}>View details <Icon name="arrow" size={16} /></Link>}
        {actions && <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </motion.article>
  );
}
