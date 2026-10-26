import "server-only";
import { aircraftMeta, liveAircraftByHex, searchShips, searchSanctions, all } from "@osint/db";
import { icaoCountry } from "@osint/schema/aircraft";
import { search as searchAircraft } from "@/lib/flights";
import { tx, type Fact, type Item } from "../types";
import { getJson, type Source } from "../run";

const clean = (q: string) => q.trim().toUpperCase().replace(/^(ICAO|HEX|REG|CALLSIGN)\s*:?\s*/, "").replace(/\s+/g, "");

/** ICAO hex codes that match a registration, callsign or hex: live data first, then the registration database */
async function hexesFor(v: string): Promise<string[]> {
  if (/^[0-9A-F]{6}$/.test(v)) return [v.toLowerCase()];
  const [live, reg] = await Promise.all([
    all<{ hex: string }>("SELECT hex FROM aircraft_live WHERE upper(callsign) = ? OR upper(reg) = ? LIMIT 10", [v, v]),
    all<{ hex: string }>("SELECT lower(hex) AS hex FROM aircraft_db WHERE upper(reg) = ? OR upper(replace(reg, '-', '')) = ? LIMIT 10", [v, v.replace(/-/g, "")]),
  ]);
  return [...new Set([...live, ...reg].map((r) => r.hex))];
}

/** An aircraft by registration, callsign or ICAO hex: who it is and, if it's flying, where */
export const aircraftInfo: Source = { id: "aircraft.info", async run(q) {
  const v = clean(q);
  let hexes = await hexesFor(v);
  // not in our data: ask adsb.lol, which searches its whole live network
  const remote = hexes.length ? [] : await searchAircraft(v).catch(() => []);
  hexes = [...new Set([...hexes, ...remote.map((a) => a.hex)])];
  if (!hexes.length) return { found: false, headline: tx("No aircraft with this registration, callsign or code is known to us or flying now.", "هواپیمایی با این ثبت، کال‌ساین یا کد نمی‌شناسیم و الان در پرواز نیست."), raw: null };
  const meta = await aircraftMeta(hexes);
  const facts: Fact[] = [];
  const items: Item[] = [];
  const points = [];
  for (const m of meta) {
    const live = (await liveAircraftByHex(m.hex)).aircraft;
    const country = icaoCountry(m.hex);
    facts.push(
      { label: tx("ICAO code", "کد ICAO"), value: m.hex.toUpperCase() },
      { label: tx("Registration", "ثبت"), value: m.reg ?? "—" },
      { label: tx("Type", "نوع"), value: m.type ?? "—" },
      { label: tx("Registered in", "کشور ثبت"), value: country?.name ?? "—" },
      ...(m.mil ? [{ label: tx("Military", "نظامی"), value: tx("yes", "بله") }] : []),
    );
    if (live) {
      facts.push({ label: tx("Flying now as", "در حال پرواز با"), value: live.callsign ?? "—" }, { label: tx("Altitude", "ارتفاع"), value: live.on_ground ? "ground" : `${live.alt ?? "?"} ft` });
      items.push({ title: tx("Show it on the live map", "نمایش روی نقشهٔ زنده").en, sub: `${live.lat.toFixed(3)}, ${live.lon.toFixed(3)}`, url: `/en/map?l=aircraft&a.callsign=${encodeURIComponent(live.callsign ?? "")}&v=${live.lat},${live.lon},8` });
      points.push({ lat: live.lat, lon: live.lon, label: live.callsign ?? m.hex });
    }
    items.push({ title: "ADS-B Exchange", sub: tx("Full flight history (outside link)", "تاریخچهٔ کامل پرواز (پیوند بیرونی)").en, url: `https://globe.adsbexchange.com/?icao=${m.hex}` });
  }
  const flying = points.length;
  return {
    found: true, facts, items, points, raw: meta,
    headline: flying
      ? tx(`Found the aircraft; it is in the air right now.`, `هواپیما پیدا شد؛ همین الان در پرواز است.`)
      : tx(`Found the aircraft in the registration records; it isn't flying in our coverage right now.`, `هواپیما در سوابق ثبت پیدا شد؛ الان در پوشش ما در پرواز نیست.`),
  };
}};

type Photo = { thumbnail_large: { src: string }; link: string; photographer: string };

/** Photos of this exact airframe from Planespotters.net (free API; credit the photographer) */
export const aircraftPhotos: Source = { id: "aircraft.photos", async run(q) {
  const v = clean(q);
  // Planespotters answers by registration (its by-code endpoint is refused), so turn a code or callsign into one first
  const reg = /^[A-Z0-9]{1,2}-[A-Z0-9]{2,5}$/.test(v) ? v : (await aircraftMeta(await hexesFor(v))).find((m) => m.reg)?.reg;
  if (!reg) return { found: false, raw: null, headline: tx("No registration known for this aircraft, so no photos to look up.", "ثبتی برای این هواپیما نمی‌شناسیم، پس عکسی برای جست‌وجو نیست.") };
  const url = `https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(reg)}`;
  // Planespotters refuses browser-like agents on its API; it wants an app name
  const r = await getJson<{ photos: Photo[] }>(url, { headers: { "user-agent": "osint-hub/0.1" } });
  const photos = r.photos ?? [];
  return {
    found: photos.length > 0, raw: photos,
    images: photos.slice(0, 6).map((p) => ({ url: p.thumbnail_large.src, caption: `© ${p.photographer} · Planespotters.net` })),
    items: photos.slice(0, 6).map((p) => ({ title: `© ${p.photographer}`, sub: "Planespotters.net", url: p.link })),
    headline: photos.length ? tx(`${photos.length} photos of this aircraft from spotters.`, `${photos.length} عکس از این هواپیما از عکاسان هوانوردی.`)
      : tx("No spotter photos of this aircraft yet.", "هنوز عکسی از این هواپیما منتشر نشده."),
  };
}};

/** A ship by name, MMSI or IMO: our AIS data, and whether it is under sanctions */
export const shipInfo: Source = { id: "ship.info", async run(q) {
  const v = q.trim().replace(/^(MMSI|IMO)\s*:?\s*/i, "");
  const ships = (await searchShips(v)).slice(0, 10);
  const sanctioned = (await searchSanctions(/^\d{7}$/.test(v) ? `IMO ${v}` : v)).filter((h) => h.schema === "Vessel");
  const items: Item[] = [
    ...ships.map((s) => ({ title: s.name ?? `MMSI ${s.mmsi}`, sub: [`MMSI ${s.mmsi}`, s.imo && `IMO ${s.imo}`, s.destination && `→ ${s.destination}`, s.last_seen?.slice(0, 16)].filter(Boolean).join(" · "),
      url: s.lat != null ? `/en/map?l=ships&v=${s.lat},${s.lon},9` : undefined })),
    ...sanctioned.map((h) => ({ title: `⚠ ${h.name}`, sub: [h.countries.toUpperCase(), h.dataset.split(";").slice(0, 2).join(", ")].filter(Boolean).join(" · ") })),
    { title: "MarineTraffic", sub: tx("Full voyage history (outside link)", "تاریخچهٔ کامل سفر (پیوند بیرونی)").en, url: `https://www.marinetraffic.com/en/ais/index/search/all/keyword:${encodeURIComponent(v)}` },
  ];
  const points = ships.filter((s) => s.lat != null && s.lon != null).map((s) => ({ lat: s.lat!, lon: s.lon!, label: s.name ?? String(s.mmsi) }));
  return {
    found: ships.length + sanctioned.length > 0, items, points, raw: { ships, sanctioned },
    headline: sanctioned.length
      ? tx(`⚠ ${sanctioned.length} sanctioned vessel(s) match.${ships.length ? ` ${ships.length} seen in our AIS data.` : ""}`, `⚠ ${sanctioned.length} کشتی تحریم‌شده منطبق است.${ships.length ? ` ${ships.length} در دادهٔ AIS ما دیده شده.` : ""}`)
      : ships.length ? tx(`${ships.length} ships seen in our AIS data match.`, `${ships.length} کشتی در دادهٔ AIS ما منطبق است.`)
        : tx("No matching ship in our AIS data or on sanctions lists.", "کشتی منطبقی در دادهٔ AIS ما یا فهرست تحریم‌ها نیست."),
  };
}};
