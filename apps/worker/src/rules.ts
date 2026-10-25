import type { EventType } from "@osint/schema";
import { findPlaces } from "./gazetteer";
import type { TgPost } from "./telegram";

// Free, offline fallback for when no Claude API key is configured.
// Less accurate than AI extraction: events are labelled "keyword match" in the UI.

const ZW = "[\\s\\u200c]*"; // Persian words may be joined by space or zero-width non-joiner
const r = (s: string) => new RegExp(s.replaceAll("_", ZW), "iu");

// the keyword that appears earliest in the post decides the type (news leads with the event);
// ties go to the first entry, so "air strike" counts as an attack, not a labour strike
const TYPES: [EventType, RegExp][] = [
  ["internet", r("قطع(ی)?_(شبکه_)?اینترنت|اختلال_(در_)?اینترنت|internet (shutdown|outage|blackout|disruption)")],
  ["execution", r("اعدام|\\bexecut(ed|ion)")],
  ["explosion", r("انفجار|\\bblasts?\\b|\\bexplosions?\\b")],
  ["attack", r("اصابت|حمله_(هوایی|پهپادی|موشکی)|حملات_(هوایی|پهپادی|موشکی)|air_?strikes?|drone strikes?|missile strikes?|\\bshot dead\\b|تیراندازی")],
  ["fire", r("آتش_سوزی|حریق|آتش_گرفت|\\bfire broke|\\bblaze\\b")],
  ["strike", r("اعتصاب|\\bstrikes?\\b(?! drone)|\\bwalkout\\b")],
  ["protest", r("تجمع|تظاهرات|معترضان|اعتراضات|راهپیمایی_اعتراضی|\\bprotest(s|ers)?\\b|\\brall(y|ies)\\b|\\bdemonstrat")],
  ["arrest", r("بازداشت|دستگیر|\\barrest(ed)?\\b|\\bdetain(ed)?\\b")],
  ["military", r("پدافند|رزمایش|ستون_نظامی|air defen[cs]e|\\bAA activity|military convoy|\\bIRGC (drill|exercise|training|convoy)|\\b(military )?(drill|exercise|training)s?\\b")],
];

// statements and interviews mention attacks and armies all the time without reporting one
const SPEECH = r("\\bگفت\\b|اعلام_کرد|افزود|تاکید_کرد|تأکید_کرد|مصاحبه|گفت_و_گو|گفتگو|سخنرانی|هشدار_داد|\\bsaid\\b|\\bsays\\b|\\btold\\b|\\bwarned\\b|interview|statement");
const SPEECH_PRONE = new Set<EventType>(["attack", "military", "strike"]);
// corrections and debunks are not events
const DENIAL = r("\\bno (blast|explosion|attack)s?\\b|not (a|an) (blast|explosion)|تکذیب|صحت_ندارد|شایعه|ویدیوی?_قدیمی|old video|\\bfake\\b|\\bdebunk");

// a foreign place named before any Iranian one means the event happened abroad
const FOREIGN = r("عربستان|امارات|عراق|اسرائیل|لبنان|سوریه|یمن|آمریکا|پاکستان|افغانستان|ترکیه|قطر|بحرین|کویت|عمان|اوکراین|روسیه|غزه|\\b(Saudi|UAE|Emirates|Iraq|Israel|Lebanon|Syria|Yemen|Pakistan|Afghanistan|Turkey|Qatar|Bahrain|Kuwait|Oman|Ukraine|Russia|Gaza)\\b");

const LEAD = 300; // places must be named near the start: later mentions are usually background
// explicit "lat, lon" in the post (OSINT channels often give them)
const COORDS = /(?<![\d.])(2[5-9]|3\d)\.(\d{2,6}),\s*(4[4-9]|5\d|6[0-3])\.(\d{2,6})(?![\d.])/;

function firstType(text: string): EventType | null {
  let best: [EventType, number] | null = null;
  for (const [type, re] of TYPES) {
    const m = re.exec(text);
    if (m && (!best || m.index < best[1])) best = [type, m.index];
  }
  return best?.[0] ?? null;
}

export interface RuleEvent {
  type: EventType; province: string | null; city: string | null; lat: number; lon: number;
  precision: "city" | "province" | "country"; excerpt: string; excerptEn: string; confidence: number;
}

function excerpt(text: string) {
  return text
    .replace(/https?:\/\/\S+/g, "")            // links
    .replace(/\[[^\]]{0,80}\]/g, "")             // tags like [Delayed Post via …]
    .replace(/^\s*\S+\s*✓/u, "")                 // "Shin ✓" repost header
    .replace(/@\w+/g, "").replace(/[📡🔴🟢⚠️✅❌]/gu, "")
    .replace(/\s+/g, " ").trim().slice(0, 240);
}

// some channels post English followed by a Persian machine translation
const FA_SPLIT = /ترجمه[\s\u200c]*خودکار[\s\u200c]*فارسی:?/u;

/** [persian, english] excerpts: split bilingual posts, otherwise both are the original text */
function excerpts(text: string): [string, string] {
  const parts = text.split(FA_SPLIT);
  return parts.length > 1 ? [excerpt(parts[1]), excerpt(parts[0])] : [excerpt(text), excerpt(text)];
}

export function ruleEvents(post: TgPost): RuleEvent[] {
  const text = post.text;
  if (text.length < 20 || DENIAL.test(text)) return [];
  const [faText, enText] = excerpts(text);
  const type = firstType(text);
  if (!type) return [];
  if (SPEECH_PRONE.has(type) && SPEECH.test(text)) return [];

  const lead = text.slice(0, LEAD);
  const named = findPlaces(lead);
  const foreignAt = FOREIGN.exec(lead)?.index ?? Infinity;
  if (foreignAt < Math.min(...named.map((p) => p.at ?? Infinity))) return [];
  const c = COORDS.exec(text);
  if (c) {
    const lat = Number(`${c[1]}.${c[2]}`), lon = Number(`${c[3]}.${c[4]}`);
    const near = named[0];
    return [{ type, province: near?.province ?? null, city: near?.city ?? null, lat, lon, precision: "city", excerpt: faText, excerptEn: enText, confidence: 0.6 }];
  }
  const places = named.slice(0, 3);
  // without a named Iranian place only a nationwide internet cut is mappable
  if (places.length === 0) {
    return type === "internet"
      ? [{ type, province: null, city: null, lat: 32.4, lon: 53.7, precision: "country", excerpt: faText, excerptEn: enText, confidence: 0.3 }]
      : [];
  }
  return places.map((p) => ({
    type, province: p.province, city: p.city, lat: p.lat, lon: p.lon, precision: p.precision,
    excerpt: faText, excerptEn: enText, confidence: p.precision === "city" ? 0.45 : 0.35,
  }));
}
