// OpenSky refuses connections from Vercel's regular (AWS) functions; the edge network reaches it.
// Only /states/all for a box, with this site's own account; the flights route parses the answer.
export const runtime = "edge";

let token: { value: string; until: number } | null = null;
async function auth(): Promise<Record<string, string>> {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!token || Date.now() > token.until) {
    const r = await fetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
    });
    if (!r.ok) return {}; // anonymous still works, with fewer credits
    const j = (await r.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  }
  return { authorization: `Bearer ${token.value}` };
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams, q = new URLSearchParams({ extended: "1" });
  for (const k of ["lamin", "lomin", "lamax", "lomax"]) {
    const v = p.get(k);
    if (v != null && Number.isFinite(Number(v))) q.set(k, String(Number(v)));
  }
  const r = await fetch(`https://opensky-network.org/api/states/all?${q}`, { headers: { "user-agent": "osint-hub/0.1", ...(await auth()) } });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "public, s-maxage=60" } });
}
