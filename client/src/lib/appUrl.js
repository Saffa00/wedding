const STORAGE_KEY = "berchelle_public_url";
export const DEFAULT_PUBLIC_URL = "https://berchelle.vercel.app";

export const isLocalOrigin = (url = "") =>
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(String(url).trim());

export function normalizeOrigin(url = "") {
  const clean = String(url).trim().replace(/\/+$/, "");
  if (!clean) return "";
  try {
    const parsed = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
    return parsed.origin;
  } catch {
    return "";
  }
}

export function getSavedPublicUrl() {
  try {
    return normalizeOrigin(localStorage.getItem(STORAGE_KEY) || "");
  } catch {
    return "";
  }
}

export function savePublicUrl(url) {
  const normalized = normalizeOrigin(url);
  try {
    if (normalized) localStorage.setItem(STORAGE_KEY, normalized);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable
  }
  return normalized;
}

/**
 * Resolves the public HTTPS URL for guest invitation links and usher login links.
 * Never emits a localhost URL when a hosted production domain is available.
 */
export function resolvePublicOrigin(serverLink = "") {
  const envUrl = normalizeOrigin(import.meta.env.VITE_APP_URL || "");
  if (envUrl && !isLocalOrigin(envUrl)) return envUrl;

  const browserOrigin = typeof window !== "undefined" ? window.location.origin : "";
  if (browserOrigin && !isLocalOrigin(browserOrigin)) return browserOrigin;

  const serverOrigin = normalizeOrigin(serverLink);
  if (serverOrigin && !isLocalOrigin(serverOrigin)) return serverOrigin;

  const saved = getSavedPublicUrl();
  if (saved && !isLocalOrigin(saved)) return saved;

  return DEFAULT_PUBLIC_URL;
}
