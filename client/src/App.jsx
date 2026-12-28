import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import useAuth from "./context/useAuth";
import DashboardPage from "./pages/DashboardPage";
import LoginPage from "./pages/LoginPage";
import PostItemPage from "./pages/PostItemPage";
import SignupPage from "./pages/SignupPage";
import SearchPage from "./pages/SearchPage";
import ProtectedRoute from "./routes/ProtectedRoute";
import PublicRoute from "./routes/PublicRoute";
import AppLayout from "./layouts/AppLayout";
import LandingPage from "./pages/LandingPage";
import ProfilePage from "./pages/ProfilePage";
import NotFoundPage from "./pages/NotFoundPage";
import BrowsePage from "./pages/BrowsePage";
import ItemDetailsPage from "./pages/ItemDetailsPage";
import MyItemsPage from "./pages/MyItemsPage";
import ClaimsPage from "./pages/ClaimsPage";
import MyClaimsPage from "./pages/MyClaimsPage";

function Navigation() {
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  if (isAuthenticated && ["/dashboard", "/browse", "/items/", "/post-item", "/search", "/find-match", "/my-items", "/my-claims", "/claims-received", "/profile"].some((path) => location.pathname.startsWith(path))) return null;

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <header className="border-b border-[#dce4db] bg-[#f8f7ef] px-6 py-4">
      <nav aria-label="Main navigation" className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
        <Link className="site-brand text-slate-900" to="/"><span aria-hidden="true" className="brand-mark" />Recovery Desk</Link>
        <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-600">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard">Dashboard</Link><Link to="/browse">Browse</Link><Link to="/search">Semantic search</Link>
              <button className="cursor-pointer" onClick={handleLogout} type="button">Logout</button>
            </>
          ) : (
            <>
              <Link className="hidden sm:inline" to="/search">AI search</Link>
              <Link to="/login">Sign in</Link>
              <Link className="btn-primary" to="/signup">Sign up</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

function PostItemRoute() {
  const location = useLocation();
  const reportType = new URLSearchParams(location.search).get("type") === "FOUND" ? "FOUND" : "LOST";
  return <PostItemPage key={reportType} />;
}

function App() {
  return (
    <BrowserRouter>
      <Navigation />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/signup" element={<PublicRoute><SignupPage /></PublicRoute>} />
        <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/items/:id" element={<ItemDetailsPage />} />
          <Route path="/post-item" element={<PostItemRoute />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/find-match" element={<Navigate replace to="/search?tab=image" />} />
          <Route path="/my-items" element={<MyItemsPage />} />
          <Route path="/my-claims" element={<MyClaimsPage />} />
          <Route path="/claims-received" element={<ClaimsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
