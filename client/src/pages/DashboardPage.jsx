import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import Icon from "../components/Icon";
import useAuth from "../context/useAuth";
import api from "../lib/axios";

const statistics = [
  { label: "Lost reports", key: "lost", icon: "lost", tone: "amber" },
  { label: "Found reports", key: "found", icon: "found", tone: "success" },
  { label: "My active posts", key: "active", icon: "items" },
  { label: "Resolved reports", key: "resolved", icon: "check", tone: "neutral" },
];

const shortcuts = [
  { label: "My items", icon: "items", to: "/my-items" },
  { label: "My claims", icon: "claims", to: "/my-claims" },
  { label: "Claims received", icon: "inbox", to: "/claims-received" },
];

function Count({ value, reduced }) {
  const count = useMotionValue(0);
  const display = useTransform(count, (current) => Math.round(current).toLocaleString());
  useEffect(() => {
    if (reduced) return;
    const animation = animate(count, value, { duration: .62, ease: "easeOut" });
    return () => animation.stop();
  }, [count, reduced, value]);

  return <><span className="sr-only">{value}</span><span aria-hidden="true">{reduced ? value.toLocaleString() : <motion.span>{display}</motion.span>}</span></>;
}

function ReportAction({ found, reduced }) {
  return (
    <motion.div className="min-w-0" whileHover={reduced ? undefined : { y: -3 }} whileTap={reduced ? undefined : { scale: .98 }}>
      <Link className="surface flex h-full flex-col items-start gap-2.5 p-3.5 hover:border-indigo-300 sm:p-4.5" to={found ? "/post-item?type=FOUND" : "/post-item?type=LOST"}>
        <span className="icon-tile" data-tone={found ? "success" : "amber"}><Icon name={found ? "found" : "lost"} size={19} /></span>
        <span className="flex w-full items-center justify-between gap-1 text-sm font-bold text-slate-900 sm:text-base">{found ? "Report found" : "Report lost"} <Icon className="shrink-0 text-indigo-600" name="diagonal" size={15} /></span>
        <span className="hidden text-xs text-slate-600 sm:inline">{found ? "Let the owner know what you found." : "Share what’s missing and where."}</span>
      </Link>
    </motion.div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const [counts, setCounts] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    api.get("/items/stats")
      .then(({ data }) => {
        const values = data?.counts;
        if (!data?.success || !statistics.every(({ key }) => Number.isSafeInteger(values?.[key]) && values[key] >= 0)) {
          throw new Error("Invalid item statistics.");
        }
        if (active) setCounts(values);
      })
      .catch(() => { if (active) setError("Live item statistics are temporarily unavailable."); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [retry]);

  const stagger = { show: { transition: { staggerChildren: reduced ? 0 : .062 } } };
  const rise = {
    hidden: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 15 },
    show: { opacity: 1, y: 0, transition: { duration: reduced ? 0 : .34, ease: [.2, .75, .25, 1] } },
  };

  return (
    <motion.main animate="show" className="page-frame space-y-4 sm:space-y-5" initial="hidden" variants={stagger}>
      <motion.section className="dashboard-intro" variants={rise}>
        <div className="dashboard-radar" aria-hidden="true"><Icon className="size-[42%]" name="scan" /></div>
        <div className="relative z-10 max-w-[77%] sm:max-w-[75%]">
          <h1 className="page-title">Welcome, {user?.name?.trim().split(/\s+/)[0] || "there"}</h1>
          <p className="mt-2 text-sm leading-5 text-slate-700 sm:text-base">Report an item, look for a match, or pick up a return in progress.</p>
        </div>
      </motion.section>

      {error && <div className="feedback-entry flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert"><p>{error}</p><button className="font-semibold underline" onClick={() => { setIsLoading(true); setError(""); setRetry((value) => value + 1); }} type="button">Try again</button></div>}

      <motion.section aria-label="Item summary" aria-busy={isLoading} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3" variants={stagger}>
        {statistics.map(({ label, key, icon, tone }) => (
          <motion.div className="surface flex min-w-0 items-center gap-2.5 px-2.5 py-2.5 sm:gap-3 sm:px-3.5 sm:py-3.5" key={key} variants={rise}>
            <span className="icon-tile max-sm:size-8" data-tone={tone}><Icon name={icon} size={18} /></span>
            <div className="min-w-0">
              <p className="text-[.72rem] leading-4 font-medium text-slate-600 sm:text-xs">{label}</p>
              {isLoading ? <div aria-hidden="true" className="skeleton mt-1.5 h-5 w-8 rounded" /> : <p className="stat-value mt-0.5 text-xl leading-none font-bold tracking-tight sm:text-2xl">{error ? "—" : <Count reduced={reduced} value={counts[key]} />}</p>}
            </div>
          </motion.div>
        ))}
      </motion.section>

      <motion.div className="grid gap-3 sm:gap-4 md:grid-cols-[1.15fr_1fr]" variants={rise}>
        <section aria-labelledby="report-heading" className="flex flex-col">
          <h2 className="mb-2 text-base font-bold tracking-tight" id="report-heading">Create a report</h2>
          <div className="grid flex-1 grid-cols-2 gap-2.5 sm:gap-3"><ReportAction reduced={reduced} /><ReportAction found reduced={reduced} /></div>
        </section>
        <section className="dashboard-ai flex flex-col justify-between gap-3 rounded-xl p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-blue-300/20 bg-blue-400/15 text-blue-200"><Icon name="scan" size={19} /></span>
            <div><h2 className="text-base font-bold tracking-tight">AI Search</h2><p className="mt-0.5 text-xs leading-5 text-slate-300 sm:text-sm">Find possible matches from a description or a photo.</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-primary" to="/search"><Icon name="search" size={16} /> By description</Link>
            <Link className="btn-secondary border-white/25 bg-white/8 text-white hover:bg-white/16 hover:text-white" to="/search?tab=image"><Icon name="photo" size={16} /> By photo</Link>
          </div>
        </section>
      </motion.div>

      <motion.section aria-labelledby="shortcuts-heading" variants={rise}>
        <h2 className="mb-2 text-base font-bold tracking-tight" id="shortcuts-heading">Pick up where you left off</h2>
        <div className="surface grid divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {shortcuts.map(({ label, icon, to }) => (
            <Link className="dashboard-shortcut flex min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:text-indigo-700 sm:py-3" key={to} to={to}>
              <Icon className="shrink-0 text-indigo-600" name={icon} size={17} />{label}<Icon className="ml-auto shrink-0 text-slate-500" name="arrow" size={15} />
            </Link>
          ))}
        </div>
      </motion.section>
      {!isLoading && !error && counts?.lost === 0 && counts?.found === 0 && <p className="empty-entry text-sm text-slate-600">No reports are available yet.</p>}
    </motion.main>
  );
}
