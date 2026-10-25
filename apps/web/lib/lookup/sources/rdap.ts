import "server-only";
import { getJson } from "../run";

interface Entity { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]]; entities?: Entity[] }
export interface RdapDoc {
  ldhName?: string; name?: string; handle?: string; country?: string; type?: string; startAddress?: string; endAddress?: string;
  status?: string[]; events?: { eventAction: string; eventDate: string }[]; nameservers?: { ldhName: string }[];
  entities?: Entity[]; cidr0_cidrs?: { v4prefix?: string; v6prefix?: string; length: number }[];
}

export const rdap = (kind: "domain" | "ip", q: string) => getJson<RdapDoc>(`https://rdap.org/${kind}/${encodeURIComponent(q)}`);

/** names of entities with a role (registrar, registrant, abuse…), including nested ones */
export function entityNames(doc: RdapDoc, role: string): string[] {
  const out: string[] = [];
  const walk = (list?: Entity[]) => list?.forEach((e) => {
    if (e.roles?.includes(role)) {
      const fn = e.vcardArray?.[1]?.find((x) => x[0] === "fn")?.[3];
      if (typeof fn === "string" && fn.trim()) out.push(fn.trim());
    }
    walk(e.entities);
  });
  walk(doc.entities);
  return [...new Set(out)];
}

export const rdapEvent = (doc: RdapDoc, action: string) => doc.events?.find((e) => e.eventAction === action)?.eventDate?.slice(0, 10);
