import { forwardRef, useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useIsPresent, useReducedMotion } from "motion/react";
import { Link, useLocation, useNavigate, useOutlet } from "react-router-dom";
import Icon from "../components/Icon";
import useAuth from "../context/useAuth";

const sections = [
  { name: "Workspace", links: [
    { label: "Dashboard", to: "/dashboard", icon: "dashboard" },
    { label: "Browse items", to: "/browse", icon: "browse" },
    { label: "AI Search", to: "/search", icon: "scan" },
  ] },
  { name: "Reports", links: [
    { label: "Report lost item", to: "/post-item?type=LOST", icon: "lost" },
    { label: "Report found item", to: "/post-item?type=FOUND", icon: "found" },
    { label: "My items", to: "/my-items", icon: "items" },
  ] },
  { name: "Recovery", links: [
    { label: "My claims", to: "/my-claims", icon: "claims" },
    { label: "Claims received", to: "/claims-received", icon: "inbox" },
    { label: "Profile", to: "/profile", icon: "user" },
  ] },
];

function linkIsActive(to, location) {
  const [pathname, query] = to.split("?");
  if (pathname !== location.pathname) return false;
  if (!query) return true;
  const selected = new URLSearchParams(location.search).get("type") === "FOUND" ? "FOUND" : "LOST";
  return new URLSearchParams(query).get("type") === selected;
}

function SidebarContent({ location, user, onNavigate, onLogout, closeButton, onClose, mobile }) {
  return (
    <>
      <div className="flex h-[3.85rem] shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4">
        <Link to="/" onClick={onNavigate} className="site-brand text-white"><span className="brand-mark" aria-hidden="true" />Recovery Desk</Link>
        {mobile && <button aria-label="Close navigation" className="rounded-lg p-2 text-slate-300 hover:bg-white/10" onClick={onClose} ref={closeButton} type="button"><Icon name="close" /></button>}
      </div>
      <nav aria-label="Application navigation" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-5">
        <LayoutGroup id={mobile ? "drawer-navigation" : "desktop-navigation"}>
          {sections.map(({ name, links }) => (
            <div key={name}>
              <p className="nav-group-name mb-1.5">{name}</p>
              <div className="space-y-0.5">
                {links.map((item) => {
                  const active = linkIsActive(item.to, location);
                  return (
                    <Link aria-current={active ? "page" : undefined} className="nav-row" key={item.to} onClick={onNavigate} to={item.to}>
                      {active && <motion.span aria-hidden="true" className="nav-indicator" layoutId="active-navigation" transition={{ type: "spring", stiffness: 385, damping: 32 }} />}
                      <Icon className="relative" name={item.icon} size={17} /><span className="relative">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </LayoutGroup>
      </nav>
      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-white/5 p-2.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-md bg-indigo-600 text-sm font-semibold text-white">{(user?.name || "U").charAt(0).toUpperCase()}</div>
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{user?.name || "Account"}</p><p className="truncate text-xs text-slate-400">{user?.email || "Signed in"}</p></div>
        </div>
        <button className="mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-slate-300 hover:bg-white/10 hover:text-white" onClick={onLogout} type="button"><Icon name="logout" size={16} /> Sign out</button>
      </div>
    </>
  );
}

const RoutePanel = forwardRef(function RoutePanel({ children, reduced }, ref) {
  const present = useIsPresent();
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="route-panel"
      exit={{ opacity: 0, y: reduced ? 0 : -8, transition: { duration: reduced ? 0 : .16 } }}
      inert={!present}
      initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 14 }}
      ref={ref}
      transition={{ duration: reduced ? 0 : .32, ease: [.18, .72, .28, 1] }}
    >{children}</motion.div>
  );
});

export default function AppLayout() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const outlet = useOutlet();
  const reduced = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef(null);
  const closeButton = useRef(null);
  const drawer = useRef(null);
  const currentPath = useRef(location.pathname);
  const activeLink = sections.flatMap(({ links }) => links).find((item) => linkIsActive(item.to, location));
  const pageTitle = activeLink?.label || (location.pathname.startsWith("/items/") ? "Item details" : "Workspace");

  useEffect(() => {
    if (currentPath.current === location.pathname) return;
    currentPath.current = location.pathname;
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeAtDesktop = (event) => { if (event.matches) setIsOpen(false); };
    desktop.addEventListener("change", closeAtDesktop);
    return () => desktop.removeEventListener("change", closeAtDesktop);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isOpen]);

  function closeMenu() {
    setIsOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }

  function handleMenuKeys(event) {
    if (event.key === "Escape") {
      closeMenu();
    } else if (event.key === "Tab") {
      const controls = drawer.current?.querySelectorAll("a[href], button:not(:disabled)");
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const sidebarProps = { location, user, onLogout: handleLogout };
  return (
    <div className="workspace text-slate-900">
      <aside className="workspace-drawer fixed inset-y-0 left-0 z-30 hidden flex-col lg:flex">
        <SidebarContent {...sidebarProps} />
      </aside>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            animate={{ opacity: 1 }} className="fixed inset-0 z-40 bg-slate-950/55 lg:hidden"
            exit={{ opacity: 0 }} initial={{ opacity: 0 }} key="mobile-navigation"
            onClick={(event) => { if (event.target === event.currentTarget) closeMenu(); }}
            transition={{ duration: reduced ? 0 : .22 }}
          >
            <motion.aside
              animate={{ x: 0 }} aria-label="Navigation" aria-modal="true"
              className="workspace-drawer absolute inset-y-0 left-0 flex flex-col shadow-xl"
              exit={{ x: reduced ? 0 : "-100%" }} id="workspace-navigation"
              initial={{ x: reduced ? 0 : "-100%" }} onKeyDown={handleMenuKeys}
              ref={drawer} role="dialog" transition={{ duration: reduced ? 0 : .29, ease: [.22, .75, .28, 1] }}
            ><SidebarContent {...sidebarProps} closeButton={closeButton} mobile onClose={closeMenu} onNavigate={closeMenu} /></motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="workspace-body" inert={isOpen}>
        <header className="workspace-header sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 backdrop-blur">
          <button aria-label="Open navigation" aria-controls={isOpen ? "workspace-navigation" : undefined} aria-expanded={isOpen} className="-ml-1.5 rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden" onClick={() => setIsOpen(true)} ref={menuButton} type="button"><Icon name="menu" /></button>
          <p className="min-w-0 truncate text-sm font-semibold text-slate-800">{pageTitle}</p>
          <Link className="ml-auto flex max-w-[52%] items-center gap-2 rounded-lg p-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100" to="/profile"><span className="grid size-7 shrink-0 place-items-center rounded-md bg-indigo-100 text-xs text-indigo-800">{(user?.name || "U").charAt(0).toUpperCase()}</span><span className="truncate">{user?.name || "Your account"}</span></Link>
        </header>
        <div className="route-stage">
          <AnimatePresence initial={false} mode="popLayout">
            <RoutePanel key={location.pathname} reduced={reduced}>{outlet}</RoutePanel>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
