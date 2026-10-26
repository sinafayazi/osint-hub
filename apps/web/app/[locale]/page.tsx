import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Plane, Ship, Globe2, RadioTower, WifiOff, Satellite, ArrowUpRight, AtSign, Mail, Phone, Globe, Network, Bitcoin, UserSearch, Send, MapPin, Newspaper, Link2, Earth,
} from "lucide-react";
import { liveStats, jamCells, worldEvents } from "@osint/db";
import { WORLD_COLOR, gdeltKind, titleFromUrl, type WorldKind } from "@osint/schema/world";
import { getDict, isLocale } from "@/lib/i18n";
import { countriesOffline } from "@/lib/ioda";
import { countryName } from "@/lib/countries";
import { REGION_IDS } from "@/lib/regions";
import { fillTemplate, fmt, num } from "@/lib/format";
import { ModeOnly } from "@/components/Prefs";
import { LOOKUP_TYPES, detectType, normalizeInput, type LookupType } from "@/lib/lookup/detect";
import { InvestigateBox, InvestigateResults } from "@/components/Investigate";
import { toolViews } from "@/lib/views";
import type { InputType } from "@osint/schema";

// the tool catalog's input names for each lookup type
const TOOL_INPUT: Record<LookupType, InputType[]> = {
  username: ["username"], email: ["email"], phone: ["phone"], domain: ["domain"], url: ["url"], ip: ["ip"], crypto: ["crypto"],
  name: ["name", "company"], topic: ["keyword"], telegram: ["telegram"], place: ["coordinates"], aircraft: ["aircraft"], ship: ["vessel"], photo: [],
};

/** Outside sites that take this value in their address: the ones we can't query from here */
async function elsewhere(q: string, type: LookupType) {
  const want = TOOL_INPUT[type];
  return (await toolViews()).filter((x) => x.queryTemplate && x.inputTypes.some((i) => want.includes(i)) && (x.status?.ok ?? true))
    .slice(0, 20).map((x) => ({ name: x.name, url: fillTemplate(x.queryTemplate!, q) }));
}

const EXAMPLES = ["bellingcat.com", "8.8.8.8", "@VahidOnline"];
const TYPE_EXAMPLE = {
  username: "bellingcat", email: "info@bellingcat.com", phone: "+442079460958", domain: "bellingcat.com", ip: "8.8.8.8",
  crypto: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", name: "Wagner Group", telegram: "@VahidOnline", place: "Kyiv",
  topic: "Red Sea shipping attacks", url: "https://www.bellingcat.com/about/", aircraft: "A6-EDA", ship: "ADRIAN DARYA",
} as const;
const TYPE_ICON = {
  username: AtSign, email: Mail, phone: Phone, domain: Globe, ip: Network, crypto: Bitcoin, name: UserSearch, telegram: Send, place: MapPin,
  topic: Newspaper, url: Link2, aircraft: Plane, ship: Ship,
} as const;
const MAP_LAYERS = [
  { key: "aircraft", icon: Plane, color: "#3b82f6" }, { key: "ships", icon: Ship, color: "#14b8a6" }, { key: "world", icon: Globe2, color: "#dc2626" },
  { key: "jamming", icon: RadioTower, color: "#ef4444" }, { key: "outages", icon: WifiOff, color: "#f43f5e" }, { key: "satellites", icon: Satellite, color: "#facc15" },
] as const;

export const dynamic = "force-dynamic";

export default async function Home({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const sp = await searchParams;
  const q = normalizeInput(sp.q ?? "").slice(0, 200);
  const type: LookupType = (LOOKUP_TYPES as readonly string[]).includes(sp.type ?? "") ? (sp.type as LookupType) : detectType(q);

  if (q) {
    return (
      <div className="flex flex-col gap-6">
        <InvestigateBox key={`${q}:${type}`} t={t} locale={locale} q={q} type={type} />
        <InvestigateResults key={`r:${q}:${type}`} q={q} type={type} t={t} locale={locale} more={await elsewhere(q, type)}
          keys={["HIBP_API_KEY", "ETHERSCAN_API_KEY"].filter((k) => process.env[k])} />
      </div>
    );
  }

  // live numbers straight from our own data (the database may not exist yet on a fresh install)
  let stats = { aircraft: 0, military: 0, worldToday: 0 }, jammed = 0;
  let world: { key: string; kind: WorldKind; title: string; place: string; articles: number; lat: number; lon: number }[] = [];
  try {
    let jam, events;
    [stats, jam, events] = await Promise.all([liveStats(), jamCells(new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 13)), worldEvents(new Date().toISOString().slice(0, 10), 10, 60)]);
    jammed = jam.filter((c) => c.total >= 5 && c.bad / c.total >= 0.1).length;
    world = events.filter((e) => gdeltKind(e.code)).slice(0, 6).map((e) => ({
      key: e.key, kind: e.kind as WorldKind, title: titleFromUrl((JSON.parse(e.urls) as string[])[0] ?? ""), place: e.place, articles: e.articles, lat: e.lat, lon: e.lon,
    }));
  } catch { /* no database yet */ }
  const offline = await countriesOffline().catch(() => [] as string[]);
  const h = t.home2;
  const map = (q: string) => `/${locale}/map?${q}`;
  const tiles = [
    { label: h.stats.aircraft, value: stats.aircraft, sub: fmt(h.stats.military, { n: num(stats.military, locale) }), icon: Plane, color: "#3b82f6", href: map("l=aircraft") },
    { label: h.stats.world, value: stats.worldToday, sub: h.stats.worldSub, icon: Globe2, color: "#ef4444", href: map("l=world&v=25,30,2") },
    { label: h.stats.jamming, value: jammed, sub: h.stats.jammingSub, icon: RadioTower, color: "#f97316", href: map("l=jamming,aircraft&v=33,40,4") },
    { label: h.stats.outages, value: offline.length, sub: offline.slice(0, 4).map((iso) => countryName(iso, locale)).join(" · ") || h.stats.outagesSub, icon: WifiOff, color: "#f43f5e", href: map("l=outages,world") },
  ];
  const types = (["topic", "name", "username", "email", "phone", "domain", "url", "ip", "crypto", "telegram", "place", "aircraft", "ship"] as const)
    .map((k) => ({ k, ex: TYPE_EXAMPLE[k] }));
  const anim = (i: number) => ({ "--i": i }) as React.CSSProperties;

  return (
    <div className="flex flex-col gap-14">
      <section className="relative mx-auto flex w-full max-w-3xl flex-col items-center gap-5 pt-8 text-center sm:pt-16">
        {/* decorative radar behind the title */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[520px] w-[520px] -translate-x-1/2 -translate-y-24 opacity-70 sm:h-[640px] sm:w-[640px]">
          <div className="radar radar-grid" />
          <div className="radar radar-sweep" />
          <span className="radar-blip" style={{ top: "28%", left: "62%", animationDelay: "0.9s" }} />
          <span className="radar-blip" style={{ top: "58%", left: "30%", animationDelay: "3.4s" }} />
          <span className="radar-blip" style={{ top: "40%", left: "78%", animationDelay: "1.6s" }} />
        </div>
        <span className="anim-in inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs text-muted backdrop-blur" style={{ "--i": 0 } as React.CSSProperties}>
          <span className="relative flex h-2 w-2 text-ok"><span className="ping-ring" /><span className="relative h-2 w-2 rounded-full bg-ok" /></span>
          OSINT · {t.inv.live}
        </span>
        <h1 className="anim-in text-gradient text-4xl font-extrabold tracking-tight sm:text-6xl" style={{ "--i": 1 } as React.CSSProperties}>{t.inv.title}</h1>
        <p className="anim-in max-w-2xl text-muted sm:text-lg" style={{ "--i": 2 } as React.CSSProperties}>{t.inv.sub}</p>
        <div className="anim-in w-full" style={{ "--i": 3 } as React.CSSProperties}><InvestigateBox t={t} locale={locale} /></div>
        <div className="anim-in flex flex-wrap items-center justify-center gap-2 text-sm" style={{ "--i": 4 } as React.CSSProperties}>
          <span className="text-muted">{t.inv.examples}:</span>
          {EXAMPLES.map((e) => <Link key={e} href={`/${locale}?q=${encodeURIComponent(e)}`} className="chip ltr !py-1 hover:border-accent hover:text-accent">{e}</Link>)}
        </div>
      </section>

      {/* live numbers */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ label, value, sub, icon: Icon, color, href }, i) => (
          <Link key={label} href={href} className="card card-hover anim-in group relative overflow-hidden p-4" style={anim(5 + i)}>
            <span aria-hidden className="absolute -end-6 -top-6 h-24 w-24 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40" style={{ background: color }} />
            <span className="flex items-center gap-2 text-xs font-medium text-muted"><Icon size={14} style={{ color }} /> {label}</span>
            <span className="mt-1 block text-3xl font-extrabold tabular-nums tracking-tight">{num(value, locale)}</span>
            <span className="block truncate text-xs text-muted">{sub}</span>
          </Link>
        ))}
      </section>

      {/* the live map, as one big doorway */}
      <Link href={map("")} className="card card-hover anim-in group relative block overflow-hidden" style={anim(9)}>
        <div aria-hidden className="absolute inset-0 opacity-60 transition-opacity duration-500 group-hover:opacity-90"
          style={{ background: "radial-gradient(600px 220px at 15% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent), radial-gradient(500px 240px at 90% 100%, color-mix(in srgb, #ef4444 18%, transparent), transparent)" }} />
        <div className="relative flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-bad/15 px-2.5 py-0.5 text-xs font-semibold text-bad">
              <span className="relative flex h-2 w-2"><span className="ping-ring" /><span className="relative h-2 w-2 rounded-full bg-bad" /></span>{t.flights.live}
            </span>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">{h.mapTitle}</h2>
            <p className="mt-1 max-w-2xl text-muted">{h.mapSub}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {MAP_LAYERS.map(({ icon: Icon, key, color }) => (
                <span key={key} className="chip"><Icon size={12} style={{ color }} /> {t.live[key]}</span>
              ))}
            </div>
          </div>
          <span className="btn btn-primary shrink-0 self-start sm:self-center">{h.openMap} <ArrowUpRight size={16} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100" /></span>
        </div>
      </Link>

      {/* what you can look up */}
      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">{h.typesTitle}</h2>
          <ModeOnly mode="expert"><span className="hidden text-xs text-muted sm:block">{h.slash}</span></ModeOnly>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {types.map(({ k, ex }, i) => {
            const Icon = TYPE_ICON[k];
            return (
              <Link key={k} href={`/${locale}?q=${encodeURIComponent(ex)}&type=${k}`} className="card card-hover anim-in group flex gap-3 p-4" style={anim(10 + i)}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent/20 to-accent-2/20 text-accent transition-transform group-hover:scale-110"><Icon size={19} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t.ltype[k]}</span>
                  <ModeOnly mode="guided"><span className="block text-sm text-muted">{h.types[k]}</span></ModeOnly>
                  <span className="ltr mt-1 inline-block truncate rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-muted group-hover:text-accent">{ex}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* how it works: for people new to OSINT */}
      <ModeOnly mode="guided">
        <section className="grid gap-3 md:grid-cols-3">
          {h.steps.map((s: { title: string; text: string }, i: number) => (
            <div key={s.title} className="card anim-in flex gap-3 p-4" style={anim(20 + i)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-fg">{num(i + 1, locale)}</span>
              <span><span className="block font-semibold">{s.title}</span><span className="block text-sm text-muted">{s.text}</span></span>
            </div>
          ))}
        </section>
      </ModeOnly>

      {/* latest events */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Globe2 size={18} className="text-bad" /> {h.worldTitle}</h2>
          {world.length === 0 && <p className="text-sm text-muted">{h.none}</p>}
          {world.map((e, i) => (
            <Link key={e.key} href={map(`l=world&v=${e.lat.toFixed(2)},${e.lon.toFixed(2)},6`)} className="card card-hover anim-in flex items-start gap-3 p-3" style={anim(24 + i)}>
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: WORLD_COLOR[e.kind] }} />
              <span className="min-w-0 flex-1">
                <span className="ltr block truncate font-medium" dir="auto">{e.title}</span>
                <span className="ltr block truncate text-xs text-muted">{t.world.kind[e.kind]} · {e.place}</span>
              </span>
              <span className="shrink-0 text-xs text-muted">{fmt(t.world.articles, { n: num(e.articles, locale) })}</span>
            </Link>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Earth size={18} className="text-accent" /> {h.regionsTitle}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {REGION_IDS.filter((r) => r !== "world").map((r, i) => (
              <Link key={r} href={map(`r=${r}`)} className="card card-hover anim-in group flex flex-col gap-0.5 p-3" style={anim(24 + i)}>
                <span className="flex items-center gap-1.5 font-semibold">{t.live.regions[r]} <ArrowUpRight size={13} className="ms-auto text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100" /></span>
                <span className="line-clamp-2 text-xs text-muted">{t.live.regionDesc[r]}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
