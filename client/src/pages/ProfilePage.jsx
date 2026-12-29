import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import Icon from "../components/Icon";
import useAuth from "../context/useAuth";

export default function ProfilePage() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const createdAt = user?.createdAt ? new Date(user.createdAt) : null;
  const joined = createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "Unavailable";
  return (
    <main className="page-frame max-w-4xl">
      <h1 className="page-title flex items-center gap-3"><span className="icon-tile"><Icon name="user" /></span>Your profile</h1>
      <motion.section animate={{ opacity: 1, y: 0 }} className="surface mt-5 overflow-hidden" initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 12 }} transition={{ duration: reduced ? 0 : .32, delay: reduced ? 0 : .06 }}>
        <div className="dashboard-intro min-h-0 rounded-none border-0 border-b border-indigo-100">
          <div className="flex items-center gap-3"><div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-lg bg-indigo-600 text-xl font-bold text-white sm:size-14">{user?.name?.charAt(0).toUpperCase() || "?"}</div><div className="min-w-0"><h2 className="break-words text-xl font-bold">{user?.name || "Name unavailable"}</h2><p className="mt-1 text-sm text-slate-600">Member since {joined}</p></div></div>
        </div>
        <dl className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">{[["Name", user?.name], ["Email address", user?.email], ["Phone number", user?.phone], ["Joined", joined]].map(([label, value]) => <div className="min-w-0 border-b border-slate-200 pb-3" key={label}><dt className="text-xs font-semibold text-slate-600">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value || "Unavailable"}</dd></div>)}</dl>
      </motion.section>
      <div className="mt-4 flex flex-wrap gap-2"><Link className="btn-primary" to="/my-items">My items</Link><Link className="btn-secondary" to="/my-claims">My requests</Link></div>
    </main>
  );
}
