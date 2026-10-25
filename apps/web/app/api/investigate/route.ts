import { SOURCES } from "@/lib/lookup/sources";
import { runSource } from "@/lib/lookup/run";
import { normalizeInput } from "@/lib/lookup/detect";

// GET /api/investigate?source=<id>&q=<value> — one card per call so results stream in as each source answers
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const src = SOURCES[p.get("source") ?? ""];
  const q = normalizeInput(p.get("q") ?? "").slice(0, 200);
  if (!src || !q) return Response.json({ ok: false, error: "bad request", ms: 0 }, { status: 400 });
  return Response.json(await runSource(src, q));
}
