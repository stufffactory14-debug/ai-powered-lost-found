import { Link } from "react-router-dom";
import useAuth from "../context/useAuth";

export default function ProfilePage() {
  const { user } = useAuth();
  const createdAt = user?.createdAt ? new Date(user.createdAt) : null;
  const joined = createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "Unavailable";
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Your profile</h1>
      <p className="mt-2 text-slate-600">Your account information for this workspace.</p>
      <section className="motion-stagger mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-4 border-b border-indigo-100 bg-indigo-50 p-6 sm:p-8"><div aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-2xl font-bold text-indigo-700">{user?.name?.charAt(0).toUpperCase() || "?"}</div><div className="min-w-0"><h2 className="break-words text-xl font-semibold text-slate-900">{user?.name || "Name unavailable"}</h2><p className="mt-1 text-sm text-slate-500">Member since {joined}</p></div></div>
        <dl className="motion-stagger grid gap-7 p-6 sm:grid-cols-2 sm:p-8">{[["Name", user?.name], ["Email address", user?.email], ["Phone number", user?.phone], ["Joined", joined]].map(([label, value]) => <div key={label}><dt className="text-sm font-medium text-slate-500">{label}</dt><dd className="mt-2 break-words text-base text-slate-900">{value || "Unavailable"}</dd></div>)}</dl>
      </section>
      <p className="mt-5 text-sm leading-6 text-slate-500">These details come from your signed-in account. Editing account details is currently unavailable.</p>
      <div className="motion-stagger mt-8 flex flex-wrap gap-3"><Link className="btn-primary" to="/my-items">My items</Link><Link className="btn-secondary" to="/my-claims">My requests</Link></div>
    </main>
  );
}
