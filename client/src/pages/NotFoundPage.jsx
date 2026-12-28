import { Link } from "react-router-dom";
import useAuth from "../context/useAuth";

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();
  return (
    <main className="page-entry mx-auto flex min-h-[70vh] max-w-3xl items-center px-6 py-16">
      <section className="w-full rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-14">
        <p className="product-label">Error 404</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">This page couldn’t be found</h1>
        <p className="mx-auto mt-4 max-w-md leading-7 text-slate-600">The address may have changed, or the link may be incomplete. Choose a destination below to continue.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Link className="btn-primary" to={isAuthenticated ? "/dashboard" : "/"}>{isAuthenticated ? "Go to dashboard" : "Go home"}</Link><Link className="btn-secondary" to="/browse">Browse items</Link></div>
      </section>
    </main>
  );
}
