import "server-only";
import * as SunCalc from "suncalc";
import { recentEvents } from "@osint/db";
import { tx, type Fact, type Item } from "../types";
import { getJson, type Source } from "../run";

const UA = { "user-agent": "osint-hub/0.1 (self-hosted OSINT site)" };
// Nominatim's usage policy: at most one request per second
let nominatimQueue = Promise.resolve();
function nominatim<T>(path: string): Promise<T> {
  const next = nominatimQueue.then(() => getJson<T>(`https://nominatim.openstreetmap.org/${path}`, { headers: UA }));
  nominatimQueue = next.then(() => new Promise((r) => setTimeout(r, 1100)), () => new Promise((r) => setTimeout(r, 1100)));
  return next;
}

export function parseCoords(q: string): { lat: number; lon: number } | null {
  const m = q.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** coordinates as typed, or the first place-name match */
async function coordsOf(q: string) {
  const c = parseCoords(q);
  if (c) return c;
  const [hit] = await nominatim<{ lat: string; lon: string }[]>(`search?q=${encodeURIComponent(q)}&format=json&limit=1`);
  if (!hit) throw new Error("place not found");
  return { lat: +hit.lat, lon: +hit.lon };
}

export const placeAddress: Source = { id: "place.address", async run(q) {
  const { lat, lon } = await coordsOf(q);
  const r = await nominatim<{ display_name?: string; type?: string; address?: Record<string, string> }>(
    `reverse?lat=${lat}&lon=${lon}&format=json&zoom=16&accept-language=fa,en`);
  const a = r.address ?? {};
  const facts: Fact[] = [
    { label: tx("Coordinates", "مختصات"), value: `${lat.toFixed(5)}, ${lon.toFixed(5)}` },
    ...[["road", tx("Street", "خیابان")], ["suburb", tx("District", "محله")], ["city", tx("City", "شهر")], ["town", tx("Town", "شهرک")],
        ["county", tx("County", "شهرستان")], ["state", tx("Province / state", "استان")], ["country", tx("Country", "کشور")]]
      .filter(([k]) => a[k as string]).map(([k, label]) => ({ label: label as Fact["label"], value: a[k as string] })),
  ];
  return {
    found: !!r.display_name, facts, points: [{ lat, lon }], raw: r,
    headline: tx(`This point is at: ${r.display_name ?? "an unnamed place"}.`, `این نقطه در اینجاست: ${r.display_name ?? "مکان بی‌نام"}.`),
  };
}};

interface Meteo { timezone: string; daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[];
  precipitation_sum: number[]; cloud_cover_mean: number[]; wind_speed_10m_max: number[] } }

export const placeWeather: Source = { id: "place.weather", async run(q) {
  const { lat, lon } = await coordsOf(q);
  const m = await getJson<Meteo>(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&past_days=10&forecast_days=1&timezone=auto` +
    "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,cloud_cover_mean,wind_speed_10m_max");
  const d = m.daily;
  const items: Item[] = d.time.map((day, i) => ({
    title: day, sub: `${Math.round(d.temperature_2m_min[i])}–${Math.round(d.temperature_2m_max[i])}°C · ☁ ${Math.round(d.cloud_cover_mean[i] ?? 0)}% · 🌧 ${d.precipitation_sum[i]} mm · 💨 ${Math.round(d.wind_speed_10m_max[i])} km/h`,
  })).reverse();
  return {
    found: true, items, raw: m,
    headline: tx("Weather for the last 10 days. Does the sky, rain or wind in a photo or video match the day it claims?", "آب‌وهوای 10 روز گذشته. آیا آسمان، باران یا باد در عکس یا ویدیو با روز ادعاشده جور است؟"),
  };
}};

export const placeSun: Source = { id: "place.sun", async run(q) {
  const { lat, lon } = await coordsOf(q);
  const { timezone } = await getJson<{ timezone: string }>(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=1&daily=sunrise`);
  const local = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  const times = SunCalc.getTimes(new Date(), lat, lon);
  const deg = (r: number) => (r * 180) / Math.PI;
  const { sunrise, sunset, solarNoon } = times;
  // polar day or night: the sun doesn't rise or set today
  if (!sunrise || !sunset) return { found: false, raw: { timezone }, headline: tx("The sun does not rise or set here today (polar day/night).", "خورشید امروز اینجا طلوع یا غروب نمی‌کند (روز/شب قطبی).") };
  const items: Item[] = [];
  for (let t = new Date(sunrise); t < sunset; t = new Date(t.getTime() + 3_600_000)) {
    const p = SunCalc.getPosition(t, lat, lon);
    const az = (deg(p.azimuth) + 180) % 360; // suncalc measures from south
    items.push({ title: local(t), sub: `☀ ${Math.round(az)}° · ↑${Math.round(deg(p.altitude))}° · shadow → ${Math.round((az + 180) % 360)}°` });
  }
  return {
    found: true, items, raw: { timezone, times },
    facts: [
      { label: tx("Sunrise", "طلوع"), value: local(sunrise) }, ...(solarNoon ? [{ label: tx("Solar noon", "ظهر خورشیدی"), value: local(solarNoon) }] : []),
      { label: tx("Sunset", "غروب"), value: local(sunset) }, { label: tx("Time zone", "منطقه‌ی زمانی"), value: timezone },
    ],
    headline: tx("Sun direction and shadow direction (degrees from north) for each hour today. Compare with shadows in a photo to estimate the time it was taken.",
                 "جهت خورشید و جهت سایه (درجه از شمال) برای هر ساعت امروز. با سایه‌های داخل عکس مقایسه کنید تا ساعت عکاسی را تخمین بزنید."),
  };
}};

/** Web Mercator tile containing a point */
export function tileOf(lat: number, lon: number, z: number) {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lon + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n), z };
}

export const placeSatellite: Source = { id: "place.satellite", async run(q) {
  const { lat, lon } = await coordsOf(q);
  const t8 = tileOf(lat, lon, 8), t13 = tileOf(lat, lon, 13);
  const days = [1, 2, 3, 4, 5].map((n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10));
  return {
    found: true, raw: { lat, lon, days },
    images: [
      { url: `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/${t13.z}/${t13.y}/${t13.x}.jpg`, caption: "Sentinel-2 · 2024 (detail)" },
      ...days.map((d) => ({ url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${d}/GoogleMapsCompatible_Level9/${t8.z}/${t8.y}/${t8.x}.jpg`, caption: `NASA MODIS · ${d}` })),
    ],
    headline: tx("Satellite views of this area: a sharp yearly image, then one wide daily image per day for the last 5 days — smoke, fires, floods and clouds show up here.",
                 "تصاویر ماهواره‌ای این منطقه: یک تصویر سالانه‌ی دقیق و برای هر یک از 5 روز گذشته یک تصویر روزانه‌ی وسیع — دود، آتش، سیل و ابر اینجا دیده می‌شود."),
  };
}};

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};

export const placeEvents: Source = { id: "place.events", async run(q) {
  const c = await coordsOf(q);
  const near = (await recentEvents(new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)))
    .filter((e) => e.lat != null && km(c, { lat: e.lat, lon: e.lon! }) < 75);
  return {
    found: near.length > 0, raw: near,
    points: near.length ? [c, ...near.map((e) => ({ lat: e.lat!, lon: e.lon!, label: e.type }))] : [],
    items: near.map((e) => ({ title: `${e.event_date} · ${e.type}`, sub: e.summary_en.slice(0, 100), url: `https://t.me/${e.channel}/${e.post_id}` })),
    headline: near.length ? tx(`${near.length} reported events within 75 km in the last 30 days (unverified Telegram reports).`, `${near.length} رویداد گزارش‌شده در شعاع 75 کیلومتر در 30 روز گذشته (گزارش‌های تأییدنشده‌ی تلگرام).`)
      : tx("No reported events within 75 km in the last 30 days.", "در 30 روز گذشته رویدادی در شعاع 75 کیلومتر گزارش نشده."),
  };
}};
