import { Fragment } from "react";
import { Navigate, useLocation } from "react-router-dom";
import useAuth from "../context/useAuth";

function ProtectedRoute({ children }) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate replace state={{ from: location }} to="/login" />;
  }

  // Discard the previous account's private page state on a cross-tab switch.
  return <Fragment key={user.id}>{children}</Fragment>;
}

export default ProtectedRoute;
