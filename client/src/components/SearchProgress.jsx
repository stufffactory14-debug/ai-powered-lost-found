export default function SearchProgress({ children }) {
  return (
    <div className="scan-status mt-6 grid justify-items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-7 text-sm font-medium text-slate-700" role="status">
      <span className="scan-track" aria-hidden="true" />
      {children}
    </div>
  );
}
