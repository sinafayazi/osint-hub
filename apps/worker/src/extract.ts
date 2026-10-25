import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { EVENT_TYPES } from "@osint/schema";
import { PROVINCES } from "./gazetteer";
import type { TgPost } from "./telegram";

// Override with EXTRACT_MODEL (e.g. claude-haiku-5-5 for lower cost at high volume)
const MODEL = process.env.EXTRACT_MODEL ?? "claude-opus-5-5";

const ExtractedEvent = z.object({
  type: z.enum(EVENT_TYPES),
  province: z.enum(PROVINCES).nullable().describe("Iranian province in English, or null if not stated/inferable"),
  city: z.string().nullable().describe("City or town in standard English transliteration, or null"),
  place_fa: z.string().nullable().describe("The place name exactly as written in the post (Persian), or null"),
  event_date: z.string().describe("YYYY-MM-DD (Gregorian) when the event happened; use the post date if not stated"),
  summary_en: z.string().describe("One neutral sentence in English, max 30 words"),
  summary_fa: z.string().describe("One neutral sentence in Persian, max 30 words"),
  confidence: z.number().describe("0-1: how clearly the post reports this specific event and place"),
});

const BatchResult = z.object({
  posts: z.array(z.object({
    post_id: z.number().int(),
    events: z.array(ExtractedEvent).describe("Empty when the post reports no concrete event inside Iran"),
  })),
});
export type ExtractedEvent = z.infer<typeof ExtractedEvent>;

const SYSTEM = `You turn Telegram news posts (Persian or English) into structured event records for a public map of events in Iran.

Rules:
- Only record concrete, discrete events that happened (or are happening) inside Iran: protests, strikes, arrests, executions, explosions, attacks, military activity, fires, internet shutdowns, or other notable incidents. Return no events for opinion, analysis, foreign news, statements, or general commentary.
- One post may describe several events in different places: return one record per place.
- Denials, corrections and debunks ("no blast in Yazd", "this video is old") are not events: never record the denied event.
- Never invent a location. If the post names no place, set city and province to null.
- Infer the province only when the city makes it unambiguous.
- Convert Solar Hijri dates (e.g. ۲۴ مهر) to Gregorian using the post's own date as reference; relative words like "امروز"/"دیشب" are relative to the post date.
- Summaries are neutral and attribute claims ("reportedly", "according to the post"); never add facts not in the post.
- Return a record for every post_id you were given, with an empty events list when there is nothing to map.`;

const client = new Anthropic();

export async function extractEvents(posts: TgPost[]) {
  const payload = posts.map((p) => ({ post_id: p.postId, posted_at: p.postedAt, text: p.text.slice(0, 4000) }));
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(BatchResult) },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Posts (JSON):\n${JSON.stringify(payload)}` }],
  });
  if (response.stop_reason === "refusal") throw new Error(`extraction refused: ${response.stop_details?.category ?? "unknown"}`);
  if (!response.parsed_output) throw new Error(`extraction returned no parsable output (stop_reason=${response.stop_reason})`);
  return response.parsed_output.posts;
}
