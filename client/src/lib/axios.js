import axios from "axios";
import { createServerWake } from "./serverWake.js";
import { getStoredAuth, removeStoredAuth } from "../utils/authStorage.js";

const api = axios.create({
  timeout: 30000,
  baseURL: import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api"),
});

export const wakeServer = createServerWake(
  () => axios.get("/health", { baseURL: api.defaults.baseURL, timeout: 45000 }),
  (detail) => window.dispatchEvent(new CustomEvent("server:status", { detail })),
);

api.interceptors.request.use(async (config) => {
  const { token } = getStoredAuth();
  if (import.meta.env.PROD) {
    await wakeServer();
    if (getStoredAuth().token !== token) throw new axios.CanceledError("Session changed.");
  }
  // A rejected login is not evidence that the stored session has expired.
  if (config.url === "/auth/login" || config.url === "/auth/signup") return config;

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    config.authToken = token;
  }

  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  const token = error.config?.authToken;
  if (error.response?.status === 401 && token && getStoredAuth().token === token) {
    removeStoredAuth();
    window.dispatchEvent(new Event("auth:expired"));
    if (window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
  }
  return Promise.reject(error);
});

export default api;
