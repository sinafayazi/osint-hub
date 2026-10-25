// Client-safe: guesses what kind of thing the user typed.
export const LOOKUP_TYPES = ["username", "email", "phone", "domain", "url", "ip", "crypto", "name", "topic", "telegram", "place", "aircraft", "ship", "photo"] as const;
export type LookupType = (typeof LOOKUP_TYPES)[number];

/** Persian (۰-۹) and Arabic (٠-٩) digits → ASCII, trimmed */
export function normalizeInput(raw: string) {
  return raw.trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function detectType(raw: string): LookupType {
  const q = normalizeInput(raw);
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(q)) return "email";
  if (/^(t\.me\/|https?:\/\/t\.me\/)/i.test(q)) return "telegram";
  if (/^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(q)) return "place";
  // ships and aircraft need their prefix or a registration shape; bare numbers stay phone numbers
  if (/^(mmsi|imo)\s*:?\s*\d{7,9}$/i.test(q)) return "ship";
  if (/^(icao|hex)\s*:?\s*[0-9a-f]{6}$/i.test(q) || /^[A-Z0-9]{1,2}-[A-Z0-9]{2,5}$/.test(q)) return "aircraft";
  // a link to a page (with a path), not just a website
  if (/^https?:\/\/[^/\s]+\/\S+/i.test(q)) return "url";
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(q) || /^[0-9a-f:]+:[0-9a-f:]+$/i.test(q)) return "ip";
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(q) || /^0x[a-fA-F0-9]{40}$/.test(q) || /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)) return "crypto";
  if (/^\+?[\d\s\-()]{7,}$/.test(q) && q.replace(/\D/g, "").length >= 7) return "phone";
  if (/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(q)) return "domain";
  // hashtags, quoted phrases and longer questions are topics; short phrases are probably names
  if (/^#\S/.test(q) || /^["«].+["»]$/.test(q) || q.split(/\s+/).length >= 4) return "topic";
  if (/\s/.test(q) || /[؀-ۿ]/.test(q)) return "name";
  return "username";
}

export type CryptoChain = "btc" | "eth" | "tron";
export function cryptoChain(q: string): CryptoChain | null {
  if (/^0x[a-fA-F0-9]{40}$/.test(q)) return "eth";
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)) return "tron";
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(q)) return "btc";
  return null;
}

/** bare host from a domain or URL input */
export function hostOf(q: string) {
  return normalizeInput(q).replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "").replace(/^www\./i, "").toLowerCase();
}
