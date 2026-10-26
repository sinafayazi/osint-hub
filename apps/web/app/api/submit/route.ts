import { addSubmission } from "@osint/db";

// naive in-memory rate limit per process; no IPs are stored
let window = { start: Date.now(), count: 0 };

export async function POST(req: Request) {
  if (Date.now() - window.start > 60_000) window = { start: Date.now(), count: 0 };
  if (++window.count > 30) return Response.json({ error: "busy" }, { status: 429 });

  const body = await req.json().catch(() => null);
  const kind = body?.kind === "broken" ? "broken" : body?.kind === "suggest" ? "suggest" : null;
  if (!kind) return Response.json({ error: "bad request" }, { status: 400 });
  const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  const url = clip(body.url, 500);
  if (kind === "suggest" && !/^https?:\/\//.test(url ?? "")) return Response.json({ error: "url required" }, { status: 400 });
  await addSubmission({ kind, tool_id: clip(body.toolId, 80), url, note: clip(body.note, 1000) });
  return Response.json({ ok: true });
}
