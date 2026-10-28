import { z } from "zod";

export const INPUT_TYPES = [
  "username", "name", "email", "phone", "domain", "ip", "url", "image", "video",
  "coordinates", "aircraft", "vessel", "company", "crypto", "keyword", "telegram",
] as const;
export const InputType = z.enum(INPUT_TYPES);
export type InputType = z.infer<typeof InputType>;

export const CATEGORIES = [
  "search", "social", "username", "email-phone", "domain-ip", "image-video",
  "geolocation", "satellite", "aviation", "maritime", "military", "conflict",
  "companies", "crypto", "archives", "telegram", "iran", "verification", "opsec", "frameworks",
] as const;
export const Category = z.enum(CATEGORIES);
export type Category = z.infer<typeof Category>;

const Localized = z.object({ en: z.string().min(1), fa: z.string().min(1) });
export type Localized = z.infer<typeof Localized>;

export const Tool = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  url: z.url(),
  category: Category,
  description: Localized,
  howTo: Localized.optional(),
  tags: z.array(z.string()).default([]),
  cost: z.enum(["free", "freemium", "paid"]),
  signup: z.boolean().default(false),
  api: z.boolean().default(false),
  difficulty: z.enum(["beginner", "intermediate", "expert"]).default("beginner"),
  region: z.string().default("global"),
  inputTypes: z.array(InputType).default([]),
  // `{q}` is replaced with the URL-encoded query
  queryTemplate: z.string().includes("{q}").optional(),
  kind: z.enum(["web", "cli", "extension", "dataset", "app"]).default("web"),
  // only reachable from inside Iran: the link checker can't judge it from abroad
  geofenced: z.boolean().default(false),
});
export type Tool = z.infer<typeof Tool>;

export const Recipe = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  input: InputType,
  title: Localized,
  summary: Localized,
  steps: z.array(z.object({
    title: Localized,
    detail: Localized,
    tools: z.array(z.string()).default([]),
  })).min(1),
});
export type Recipe = z.infer<typeof Recipe>;

export const Channel = z.object({
  handle: z.string().regex(/^[A-Za-z0-9_]{4,}$/),
  name: Localized,
  enabled: z.boolean().default(true),
  /** iran: Persian/Iran channels (keyword rules work); world: anywhere else (needs Claude extraction) */
  scope: z.enum(["iran", "world"]).default("iran"),
});
export type Channel = z.infer<typeof Channel>;

export const EVENT_TYPES = [
  "protest", "strike", "arrest", "execution", "explosion", "attack", "military",
  "fire", "internet", "other",
] as const;
export const EventType = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventType>;
