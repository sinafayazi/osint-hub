import { getDb } from "@osint/db";
import { loadTools } from "@osint/schema/load";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const TIMEOUT_MS = 15_000;
const CONCURRENCY = 8;

export interface CheckResult { ok: boolean; status: number | null; ms: number }

async function request(url: string, method: "HEAD" | "GET"): Promise<Response> {
  return fetch(url, { method, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": UA, accept: "text/html,*/*" } });
}

/** Any HTTP answer except 404/410/5xx means the site is alive (bot walls return 400/403/429 etc.). */
export const isAlive = (status: number) => status < 500 && status !== 404 && status !== 410;

/** HEAD first, GET as fallback (many sites reject HEAD). */
export async function checkUrl(url: string): Promise<CheckResult> {
  const start = Date.now();
  let status: number | null = null;
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const res = await request(url, method);
      status = res.status;
      await res.body?.cancel();
      if (isAlive(res.status)) return { ok: true, status, ms: Date.now() - start };
    } catch { /* network error or timeout: try next method */ }
  }
  return { ok: false, status, ms: Date.now() - start };
}

export async function checkAllLinks(log = console.log) {
  const db = getDb();
  const tools = loadTools();
  const upsert = db.prepare(`
    INSERT INTO link_status (tool_id, ok, http_status, latency_ms, fail_streak, last_checked, last_ok)
    VALUES (@id, @ok, @status, @ms, CASE WHEN @ok THEN 0 ELSE 1 END, @now, CASE WHEN @ok THEN @now END)
    ON CONFLICT(tool_id) DO UPDATE SET
      ok = @ok, http_status = @status, latency_ms = @ms, last_checked = @now,
      fail_streak = CASE WHEN @ok THEN 0 ELSE fail_streak + 1 END,
      last_ok = CASE WHEN @ok THEN @now ELSE last_ok END`);

  let i = 0, failed = 0;
  const worker = async () => {
    while (i < tools.length) {
      const t = tools[i++];
      const r = await checkUrl(t.url);
      if (!r.ok) { failed++; log(`  ✗ ${t.id} (${r.status ?? "no response"}) ${t.url}`); }
      upsert.run({ id: t.id, ok: r.ok ? 1 : 0, status: r.status, ms: r.ms, now: new Date().toISOString() });
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  log(`links: checked ${tools.length}, failing ${failed}`);
}
