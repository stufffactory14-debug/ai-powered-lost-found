import axios from "axios";
import { getStoredAuth, removeStoredAuth } from "../utils/authStorage.js";

const api = axios.create({
  timeout: 30000,
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  // A rejected login is not evidence that the stored session has expired.
  if (config.url === "/auth/login" || config.url === "/auth/signup") return config;

  const { token } = getStoredAuth();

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
