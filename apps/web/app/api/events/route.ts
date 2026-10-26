import { eventViews } from "@/lib/eventData";

// Public JSON feed of extracted events, for embedding or other tools
export async function GET(req: Request) {
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 7));
  return Response.json(await eventViews(days), { headers: { "cache-control": "public, max-age=120" } });
}
