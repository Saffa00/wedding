import { supabase } from "./supabase";

const DEFAULT_API_URL = "https://berchelle-api.onrender.com";
const isLocalHost = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u);
const browserIsLocal =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "[::1]");

const envBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const BASE = !browserIsLocal && (!envBase || isLocalHost(envBase)) ? DEFAULT_API_URL : envBase || DEFAULT_API_URL;

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// Calls the Express backend with the current session token.
// Never fakes a result when offline.
export async function api(path, { method = "GET", body, timeoutMs = 25000 } = {}) {
  if (!navigator.onLine) {
    throw new ApiError("You are offline. Connect to the internet and try again.", 0);
  }
  if (!BASE) {
    throw new ApiError("VITE_API_URL is not set. Please add your Render backend URL to Vercel Environment Variables.", 0);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new ApiError(`The server at ${BASE} is taking too long to respond (waking up). Please tap Retry.`, 0);
    }
    throw new ApiError(`Cannot reach the backend server at ${BASE}. Ensure Render is online.`, 0);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    if (text.includes("<!doctype") || text.includes("<html") || text.includes("<head")) {
      throw new ApiError(
        `Received HTML instead of JSON from ${BASE}${path}. Check that VITE_API_URL points to your Render backend (https://...onrender.com).`,
        res.status
      );
    }
  }

  // Scan endpoints return meaningful JSON on 403/404/409, so callers read err.body
  if (!res.ok) {
    const errorMsg = json.error || json.result || (res.status === 401 ? "Unauthorized. Please sign in again." : `Request failed (status ${res.status}).`);
    throw new ApiError(errorMsg, res.status, json);
  }
  return json;
}
