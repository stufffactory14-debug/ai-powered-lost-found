import Icon from "./Icon";

export default function SearchProgress({ children }) {
  return (
    <div className="scan-status surface mt-4 grid justify-items-center gap-3 px-4 py-6 text-center text-sm font-medium text-slate-700" role="status">
      <span className="icon-tile"><Icon name="scan" /></span>
      <span className="scan-track" aria-hidden="true" />
      {children}
    </div>
  );
}
