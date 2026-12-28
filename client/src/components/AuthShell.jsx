import { Link } from "react-router-dom";

export default function AuthShell({ children, mode }) {
  const isLogin = mode === "login";
  return (
    <main className="auth-layout page-entry mx-auto grid max-w-6xl items-stretch gap-0 px-6 py-10 sm:py-16 lg:grid-cols-[.9fr_1fr]">
      <section className="hidden flex-col justify-between rounded-l-xl bg-[#112c24] p-10 text-white lg:flex">
        <Link className="site-brand" to="/"><span aria-hidden="true" className="brand-mark" />Recovery Desk</Link>
        <div className="my-10 max-w-sm">
          <p className="font-mono text-xs font-medium uppercase tracking-wide text-indigo-200">Lost &amp; Found</p>
          <p className="mt-4 font-serif text-5xl leading-[1.05] tracking-tight">A way back to what’s missing.</p>
          <p className="mt-5 leading-7 text-emerald-50/75">Browse active reports, compare potential matches, and track requests from claim to return.</p>
        </div>
        <Link className="w-fit text-sm font-semibold text-indigo-200 hover:underline" to="/">Back to home <span aria-hidden="true">↗</span></Link>
      </section>
      <section className="flex justify-center rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 lg:rounded-l-none">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{isLogin ? "Sign in to your account" : "Create your account"}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{isLogin ? "Open your reports, searches, and recovery requests." : "Create an account to report lost or found items and request a return."}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
