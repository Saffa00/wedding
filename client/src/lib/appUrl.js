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

/**
 * Normalizes a phone number into digits-only international format for WhatsApp deep links.
 * Converts local Sierra Leone numbers (0XXXXXXXX or 8-digit XXXXXXXX) to 232XXXXXXXX.
 */
export function formatWhatsAppDigits(raw = "") {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0") && digits.length >= 9 && digits.length <= 10) {
    return `232${digits.slice(1)}`;
  }
  if (digits.length === 8) {
    return `232${digits}`;
  }
  return digits.length >= 10 ? digits : "";
}
