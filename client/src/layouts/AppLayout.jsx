import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import useAuth from "../context/useAuth";

const navigation = [
  { label: "Dashboard", to: "/dashboard" },
  { label: "Browse items", to: "/browse" },
  { label: "Report lost item", to: "/post-item?type=LOST" },
  { label: "Report found item", to: "/post-item?type=FOUND" },
  { label: "AI Search & Find Match", to: "/search" },
  { label: "My items", to: "/my-items" },
  { label: "My claims", to: "/my-claims" },
  { label: "Claims received", to: "/claims-received" },
  { label: "Profile", to: "/profile" },
];

function linkIsActive(to, location) {
  const [pathname, query] = to.split("?");
  return pathname === location.pathname && (!query || new URLSearchParams(query).get("type") === new URLSearchParams(location.search).get("type"));
}

function AppLayout() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef(null);
  const closeButton = useRef(null);
  const pageTitle = navigation.find((item) => linkIsActive(item.to, location))?.label
    || (location.pathname.startsWith("/items/") ? "Item details" : "Workspace");

  useEffect(() => {
    if (!isOpen) return;
    closeButton.current?.focus();
    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setIsOpen(false);
        menuButton.current?.focus();
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="workspace min-h-screen bg-slate-50 text-slate-900">
      <button
        aria-label="Close navigation"
        className={`workspace-backdrop fixed inset-0 z-30 bg-slate-950/40 lg:hidden ${isOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={() => setIsOpen(false)}
        type="button"
        tabIndex={-1}
      />
      <aside id="workspace-navigation" className={`workspace-drawer fixed inset-y-0 left-0 z-40 flex w-64 max-w-[90vw] flex-col bg-[#112c24] text-slate-200 shadow-xl transition-[translate,visibility] lg:visible lg:translate-x-0 lg:shadow-none ${isOpen ? "visible translate-x-0" : "invisible -translate-x-full"}`}>
        <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
          <Link to="/" className="site-brand text-white"><span className="brand-mark" aria-hidden="true" />Recovery Desk</Link>
          <button aria-label="Close navigation" className="ml-auto rounded-lg p-2 text-slate-300 hover:bg-white/10 lg:hidden" onClick={() => { setIsOpen(false); menuButton.current?.focus(); }} ref={closeButton} type="button">×</button>
        </div>
        <nav aria-label="Application navigation" className="flex-1 space-y-1 overflow-y-auto px-4 py-6">
          {navigation.map((item) => {
            const active = linkIsActive(item.to, location);
            return <Link
              aria-current={active ? "page" : undefined}
              className={`nav-row relative block rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${active ? "bg-white/12 text-white" : "text-emerald-50/75 hover:bg-white/10 hover:text-white"}`}
              data-active={active}
              key={item.to}
              onClick={() => setIsOpen(false)}
              to={item.to}
            >
              {item.label}
            </Link>;
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-lg bg-white/5 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-400 font-semibold text-white">{(user?.name || "U").charAt(0).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{user?.name || "Account"}</p><p className="truncate text-xs text-slate-400">{user?.email || "Signed in"}</p></div>
          </div>
          <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-white/10 hover:text-white" onClick={handleLogout} type="button">Sign out</button>
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-8">
          <button aria-label="Open navigation" aria-controls="workspace-navigation" aria-expanded={isOpen} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setIsOpen(true)} ref={menuButton} type="button">☰</button>
          <p className="ml-3 min-w-0 truncate text-sm font-semibold text-slate-700 lg:ml-0">{pageTitle}</p>
          <Link className="ml-auto max-w-[45%] truncate rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50" to="/profile">{user?.name || "Your account"}</Link>
        </header>
        <div className="page-entry" key={location.pathname}><Outlet /></div>
      </div>
    </div>
  );
}

export default AppLayout;
