export default function ResultSkeleton({ label }) {
  return (
    <div className="mt-7" role="status">
      <p className="sr-only">{label}</p>
      <div aria-hidden="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((index) => <div className="overflow-hidden rounded-xl border border-slate-200 bg-panel" key={index}><div className="skeleton h-32" /><div className="space-y-3 p-4"><div className="skeleton h-3 w-2/3 rounded" /><div className="skeleton h-3 w-1/2 rounded" /></div></div>)}
      </div>
    </div>
  );
}
