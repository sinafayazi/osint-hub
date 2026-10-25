// One page URL holds every layer's settings: each layer owns the keys that start with its prefix ("a." aircraft, "s." ships…).

/** The keys of one part, prefix removed */
export function pickQuery(search: string, prefix: string): URLSearchParams {
  const out = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(search)) if (k.startsWith(prefix)) out.set(k.slice(prefix.length), v);
  return out;
}

/** `search` with one part replaced by `qs`, every other key kept */
export function mergeQuery(search: string, prefix: string, qs: string): string {
  const p = new URLSearchParams(search);
  for (const k of [...p.keys()]) if (k.startsWith(prefix)) p.delete(k);
  for (const [k, v] of new URLSearchParams(qs)) p.set(prefix + k, v);
  return p.toString();
}

/** Read one part from the page URL */
export const readQueryPart = (prefix: string) => pickQuery(window.location.search, prefix);

/** Write one part into the page URL without a navigation */
export function writeQueryPart(prefix: string, qs: string) {
  const s = mergeQuery(window.location.search, prefix, qs);
  window.history.replaceState(window.history.state, "", s ? `?${s}` : window.location.pathname);
}

/** Set or remove one plain key in the page URL */
export function writeParam(key: string, value: string | null) {
  const p = new URLSearchParams(window.location.search);
  if (value == null) p.delete(key); else p.set(key, value);
  const s = p.toString();
  window.history.replaceState(window.history.state, "", s ? `?${s}` : window.location.pathname);
}
