import type { EventType } from "@osint/schema";

// distinct, colour-blind-friendly hues that read on light and dark maps
export const EVENT_COLOR: Record<EventType, string> = {
  protest: "#e8590c", strike: "#f59f00", arrest: "#7048e8", execution: "#c2255c", explosion: "#e03131",
  attack: "#a61e4d", military: "#1c7ed6", fire: "#fd7e14", internet: "#0ca678", other: "#868e96",
};

export interface EventView {
  id: number; channel: string; postId: number; type: EventType; date: string;
  province: string | null; provinceFa: string | null; city: string | null; placeFa: string | null;
  lat: number; lon: number; precision: "city" | "province" | "country";
  summary: { en: string; fa: string }; confidence: number; method: "ai" | "rules";
}
