import { cached } from "@/lib/cache";

export const dynamic = "force-dynamic";

// oblast centres (their capitals); alerts.com.ua names them in English
const AT: Record<string, [number, number]> = {
  "Vinnytsia oblast": [49.23, 28.47], "Volyn oblast": [50.75, 25.33], "Dnipropetrovsk oblast": [48.46, 35.05], "Donetsk oblast": [48.0, 37.8],
  "Zhytomyr oblast": [50.25, 28.66], "Zakarpattia oblast": [48.62, 22.29], "Zaporizhzhia oblast": [47.84, 35.14], "Ivano-Frankivsk oblast": [48.92, 24.71],
  "Kyiv oblast": [50.3, 30.6], "Kirovohrad oblast": [48.51, 32.26], "Luhansk oblast": [48.57, 39.31], "Lviv oblast": [49.84, 24.03],
  "Mykolaiv oblast": [46.97, 31.99], "Odesa oblast": [46.48, 30.73], "Poltava oblast": [49.59, 34.55], "Rivne oblast": [50.62, 26.25],
  "Sumy oblast": [50.91, 34.8], "Ternopil oblast": [49.55, 25.59], "Kharkiv oblast": [49.99, 36.23], "Kherson oblast": [46.64, 32.62],
  "Khmelnytskyi oblast": [49.42, 26.98], "Cherkasy oblast": [49.44, 32.06], "Chernivtsi oblast": [48.29, 25.94], "Chernihiv oblast": [51.49, 31.29],
  "Kyiv": [50.45, 30.52],
};

/** Ukraine air-raid alerts per oblast, right now (alerts.com.ua, free, no key) */
export async function GET() {
  try {
    const states = await cached("ua-alerts", 30_000, async () => {
      const r = await fetch("https://alerts.com.ua/api/states", { headers: { "user-agent": "Mozilla/5.0 (compatible; osint-hub/0.1)" }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`alerts.com.ua HTTP ${r.status}`);
      const d = (await r.json()) as { states: { id: number; name: string; name_en: string; alert: boolean; changed: string }[] };
      return d.states.filter((s) => AT[s.name_en]).map((s) => ({ id: s.id, en: s.name_en, uk: s.name, alert: s.alert, since: s.changed, lat: AT[s.name_en][0], lon: AT[s.name_en][1] }));
    });
    return Response.json(states, { headers: { "cache-control": "public, max-age=30" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
