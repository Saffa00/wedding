import { supabase } from "./supabase";

const DEFAULT_API_URL = "https://berchelle-api.onrender.com";
const isLocalHost = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u);
const browserIsLocal =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "[::1]");

const envBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const BASE = !browserIsLocal && (!envBase || isLocalHost(envBase)) ? DEFAULT_API_URL : envBase || DEFAULT_API_URL;

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks if the Render backend is awake via GET /health.
 */
export async function checkBackendHealth(timeoutMs = 12000) {
  if (!navigator.onLine) return false;
  try {
    const res = await fetchWithTimeout(`${BASE}/health`, { cache: "no-store" }, timeoutMs);
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    return data?.ok === true;
  } catch {
    return false;
  }
}

/**
 * Calls the Express backend with the current session token.
 * Automatically retries transient Render cold-start timeouts and 502/503/504 responses.
 * Never fakes a result when offline.
 */
export async function api(path, { method = "GET", body, timeoutMs = 25000, retries = 2 } = {}) {
  if (!navigator.onLine) {
    throw new ApiError("You are offline. Connect to the internet and try again.", 0);
  }
  if (!BASE) {
    throw new ApiError("VITE_API_URL is not set. Please add your Render backend URL to Vercel Environment Variables.", 0);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const payload = body ? JSON.stringify(body) : undefined;

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `${BASE}${path}`,
        { method, cache: "no-store", headers, body: payload },
        timeoutMs
      );

      if (TRANSIENT_STATUSES.has(res.status) && attempt < retries) {
        await sleep(1500 * (attempt + 1));
        continue;
      }

      const text = await res.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {
        if (text.includes("<!doctype") || text.includes("<html") || text.includes("<head")) {
          throw new ApiError(
            `Received HTML instead of JSON from ${BASE}${path}. Check that VITE_API_URL points to your Render backend.`,
            res.status
          );
        }
      }

      // Scan endpoints return meaningful JSON on 403/404/409, so callers read err.body
      if (!res.ok) {
        const errorMsg =
          json.error ||
          json.result ||
          (res.status === 401 ? "Unauthorized. Please sign in again." : `Request failed (status ${res.status}).`);
        throw new ApiError(errorMsg, res.status, json);
      }
      return json;
    } catch (err) {
      lastErr = err;
      const isTransient =
        err?.name === "AbortError" ||
        (err instanceof TypeError) ||
        (err instanceof ApiError && (err.status === 0 || TRANSIENT_STATUSES.has(err.status)));

      if (isTransient && attempt < retries) {
        await sleep(1500 * (attempt + 1));
        continue;
      }

      if (err?.name === "AbortError") {
        throw new ApiError(`The server at ${BASE} is still waking up. Please tap Retry.`, 0);
      }
      if (err instanceof ApiError) throw err;
      throw new ApiError(`Cannot reach the Berchelle Reception server at ${BASE}. Please tap Retry.`, 0);
    }
  }

  throw lastErr;
}
