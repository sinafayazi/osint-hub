import "server-only";
import { cached } from "../cache";
import type { CardData } from "./types";

export interface Source { id: string; run: (q: string) => Promise<CardData> }

const TIMEOUT_MS = 25_000;

export async function runSource(src: Source, q: string) {
  const start = Date.now();
  try {
    const data = await cached(`lookup:${src.id}:${q}`, 10 * 60_000, () =>
      Promise.race([src.run(q), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS))]));
    return { ok: true as const, data, ms: Date.now() - start };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message, ms: Date.now() - start };
  }
}

const UA = "Mozilla/5.0 (compatible; osint-hub/0.1)";

/** fetch JSON with a timeout; throws on HTTP errors */
export async function getJson<T = unknown>(url: string, init?: RequestInit & { timeout?: number }): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "user-agent": UA, accept: "application/json", ...init?.headers }, signal: AbortSignal.timeout(init?.timeout ?? 15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}
