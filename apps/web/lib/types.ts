import type { Tool } from "@osint/schema";

export interface ToolStatus { ok: boolean; failStreak: number; lastChecked: string }
export type ToolView = Tool & { status?: ToolStatus };

export const DEAD_AFTER = 3;
export const isDead = (t: ToolView) => !t.geofenced && !!t.status && t.status.failStreak >= DEAD_AFTER;
