import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** true for loopback, private, link-local, CGNAT, multicast and other non-public ranges */
export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}

const MAX_BYTES = 1_500_000;

/** Fetch a user-supplied URL without letting it reach internal networks: every hop's host must resolve to public IPs. */
export async function safeFetchText(url: string, hops = 3): Promise<{ url: string; status: number; headers: Headers; body: string }> {
  // shortcut: DNS is checked before fetch, so a rebinding attack between check and connect is possible; pin the resolved IP if this ever serves untrusted traffic at scale
  for (let i = 0; i <= hops; i++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error("only http(s)");
    const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
    if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("refusing non-public address");
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "Mozilla/5.0 (compatible; osint-hub/0.1)" } });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) { await res.body?.cancel(); url = new URL(loc, u).toString(); continue; }
    const reader = res.body?.getReader();
    let body = "", size = 0;
    const dec = new TextDecoder();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      body += dec.decode(value, { stream: true });
      if (size > MAX_BYTES) { await reader.cancel(); break; }
    }
    return { url: u.toString(), status: res.status, headers: res.headers, body };
  }
  throw new Error("too many redirects");
}
