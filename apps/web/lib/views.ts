import "server-only";
import { allLinkStatus } from "@osint/db";
import { catalog } from "./data";
import type { ToolView } from "./types";

export async function toolViews(): Promise<ToolView[]> {
  let status = new Map<string, { ok: number; fail_streak: number; last_checked: string }>();
  try { status = await allLinkStatus(); } catch { /* DB unavailable: show catalog without status */ }
  return catalog().tools.map((t) => {
    const s = status.get(t.id);
    return s ? { ...t, status: { ok: !!s.ok, failStreak: s.fail_streak, lastChecked: s.last_checked } } : t;
  });
}
