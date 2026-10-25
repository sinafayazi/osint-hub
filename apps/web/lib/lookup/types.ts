import type { LookupType } from "./detect";

// Client-safe shape every source returns; one generic card renders all of them.
export type Text = { en: string; fa: string };
export const tx = (en: string, fa: string): Text => ({ en, fa });

export interface Fact { label: Text; value: string | Text; pivot?: LookupType }
export interface Item { title: string; sub?: string; url?: string; pivot?: LookupType; image?: string }
export interface Point { lat: number; lon: number; label?: string }

export interface CardData {
  found: boolean;
  headline: Text;          // one plain sentence for beginners
  facts?: Fact[];
  items?: Item[];
  points?: Point[];
  images?: { url: string; caption: string }[];
  raw?: unknown;           // shown in expert mode
}

export interface CardResponse { ok: true; data: CardData; ms: number }
export interface CardError { ok: false; error: string; ms: number }
