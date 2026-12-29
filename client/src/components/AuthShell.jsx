import { Link } from "react-router-dom";
import Icon from "./Icon";

export default function AuthShell({ children, mode }) {
  const isLogin = mode === "login";
  return (
    <main className="auth-layout page-entry site-width mx-auto grid max-w-5xl content-center py-5 sm:py-9 md:grid-cols-[.95fr_1fr]">
      <section className="auth-panel hidden flex-col justify-between gap-5 rounded-l-xl p-7 md:flex lg:p-9">
        <div>
          <div className="grid size-11 place-items-center rounded-lg border border-blue-300/25 bg-blue-400/15 text-blue-200"><Icon name="scan" size={24} /></div>
          <p className="mt-6 max-w-xs text-3xl leading-[1.08] font-bold tracking-tight lg:text-4xl">A way back to what’s missing.</p>
          <ul className="mt-6 grid gap-3 text-sm text-slate-300">
            <li className="flex items-center gap-3"><Icon className="text-blue-200" name="browse" size={17} /> Browse active lost and found reports</li>
            <li className="flex items-center gap-3"><Icon className="text-blue-200" name="scan" size={17} /> Compare matches by description or photo</li>
            <li className="flex items-center gap-3"><Icon className="text-blue-200" name="lock" size={17} /> Track claims through a confirmed return</li>
          </ul>
        </div>
        <Link className="flex w-fit items-center gap-2 text-sm font-semibold text-indigo-200 hover:underline" to="/"><Icon name="back" size={16} /> Back to home</Link>
      </section>
      <section className="surface flex justify-center p-5 sm:p-8 md:rounded-l-none lg:p-10">
        <div className="w-full max-w-md">
          <h1 className="page-title">{isLogin ? "Sign in" : "Create your account"}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{isLogin ? "Open your reports, searches, and recovery requests." : "Report lost or found items and request a return."}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
