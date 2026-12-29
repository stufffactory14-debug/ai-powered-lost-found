import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import useAuth from "../context/useAuth";

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();
  return (
    <main className="page-entry mx-auto flex min-h-[70vh] max-w-3xl items-center px-6 py-16">
      <section className="surface w-full p-6 text-center sm:p-12">
        <span className="icon-tile mx-auto size-12"><Icon name="search" size={25} /></span>
        <p className="product-label mt-3">Error 404</p>
        <h1 className="page-title mt-2">This page couldn’t be found</h1>
        <p className="mx-auto mt-4 max-w-md leading-7 text-slate-600">The address may have changed, or the link may be incomplete. Choose a destination below to continue.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Link className="btn-primary" to={isAuthenticated ? "/dashboard" : "/"}>{isAuthenticated ? "Go to dashboard" : "Go home"}</Link><Link className="btn-secondary" to="/browse">Browse items</Link></div>
      </section>
    </main>
  );
}
