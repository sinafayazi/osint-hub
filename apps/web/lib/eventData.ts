import "server-only";
import { recentEvents } from "@osint/db";
import type { EventType } from "@osint/schema";
import type { EventView } from "./events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";

const provinceFa = new Map<string, string>(
  (JSON.parse(readFileSync(join(DATA_DIR, "gazetteer/iran.json"), "utf8")).provinces as { en: string; fa: string }[]).map((p) => [p.en, p.fa]));

export async function eventViews(days: number): Promise<EventView[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  try {
    return (await recentEvents(since)).filter((e) => e.lat != null && e.lon != null).map((e) => ({
      id: e.id, channel: e.channel, postId: e.post_id, type: e.type as EventType, date: e.event_date,
      province: e.province, provinceFa: e.province ? provinceFa.get(e.province) ?? null : null, city: e.city, placeFa: e.place_fa, lat: e.lat!, lon: e.lon!, precision: e.precision,
      summary: { en: e.summary_en, fa: e.summary_fa }, confidence: e.confidence, method: e.method,
    }));
  } catch {
    return [];
  }
}
