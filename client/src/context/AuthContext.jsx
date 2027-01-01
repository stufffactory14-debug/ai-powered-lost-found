import { useEffect, useState } from "react";
import AuthContext from "./authContext";
import { AUTH_STORAGE_KEY, getStoredAuth, removeStoredAuth, saveStoredAuth } from "../utils/authStorage";

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(getStoredAuth);

  useEffect(() => {
    // Events can arrive after a newer login. Always read the current session.
    const syncSession = () => setAuth(getStoredAuth());
    function onStorage(event) {
      if (event.storageArea === localStorage && (event.key === AUTH_STORAGE_KEY || event.key === null)) {
        syncSession();
      }
    }

    window.addEventListener("storage", onStorage);
    window.addEventListener("auth:expired", syncSession);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("auth:expired", syncSession);
    };
  }, []);

  function signIn(token, user) {
    saveStoredAuth(token, user);
    setAuth({ token, user });
  }

  function logout() {
    removeStoredAuth();
    setAuth({ token: null, user: null });
  }

  const value = {
    token: auth.token,
    user: auth.user,
    isAuthenticated: Boolean(auth.token && auth.user),
    signIn,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

