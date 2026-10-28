// Fast, unverified reports from OSINT Telegram channels worldwide, typed by keyword rules.

export const REPORT_KINDS = ["missile", "drone", "airstrike", "shelling", "airdefense", "explosion", "jets", "naval", "movement", "clash", "protest", "alert"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_COLOR: Record<ReportKind, string> = {
  missile: "#dc2626", drone: "#f97316", airstrike: "#b91c1c", shelling: "#ea580c", airdefense: "#eab308", explosion: "#f59e0b",
  jets: "#3b82f6", naval: "#0ea5e9", movement: "#8b5cf6", clash: "#ef4444", protest: "#22c55e", alert: "#e11d48",
};

// ordered: when several match, the one named earliest in the post wins; ties go to the first entry
const KIND_RE: [ReportKind, RegExp][] = [
  ["alert", /\b(red alert|sirens?( sounding| sound| are sounding)?|rocket alert|(missile|drone|air|ballistic) (alert|threat)|air[- ]raid (alert|warning)|take shelter|emergency warning)\b|צבע אדום/i],
  ["missile", /\b(ballistic|cruise missiles?|missiles?|ICBM|IRBM|hypersonic|Kinzhal|Iskander|Shahab|Fattah|Kheibar)\b/i],
  ["drone", /\b(drones?|UAVs?|Shaheds?|Geran(-\d)?|kamikaze|loitering munitions?|FPVs?|OWA ?UAV)\b/i],
  ["airdefense", /\b(air defen[cs]e|intercept(ed|ion|ions|or)?s?|SAMs?|Patriot|Iron Dome|David'?s Sling|Arrow[- ]?[23]|THAAD|S-[34]00|shot down)\b/i],
  ["airstrike", /\b(air ?strikes?|airstrikes?|air raids?|bomb(ed|ing)s? by (jets|aircraft)|struck by (jets|aircraft))\b/i],
  ["shelling", /\b(shell(ed|ing)|artillery|mortars?|MLRS|HIMARS|Grad rockets?|rocket fire|rockets? (fired|launched))\b/i],
  ["explosion", /\b(explosions?|blasts?|detonat(ed|ion)|loud bangs?|exploded)\b/i],
  ["jets", /\b(fighter jets?|jets? (flying|spotted|over)|F-(15|16|35)|Su-(24|25|30|34|35)|MiG-\d+|B-(1|2|52)|AWACS|tankers? (aircraft|spotted|flying)|jet activity|sonic boom)\b/i],
  ["naval", /\b(warships?|destroyers?|frigates?|aircraft carriers?|carrier strike|submarines?|navy|naval|vessels? (attacked|seized|hit)|tankers? (attacked|seized|hit)|Strait of Hormuz|Red Sea|Bab[- ]el[- ]Mandeb)\b/i],
  ["movement", /\b(military convoy|convoys?|troops? (moving|movement|massing|deployed)|deploy(ed|ment)|armou?red (column|vehicles)|tanks? (moving|spotted)|reinforcements)\b/i],
  ["clash", /\b(clash(es|ed)?|gunfire|firefights?|shoot(ing|out)|gunmen|fighting (in|near|around)|assault on|advance[sd]? (on|toward|into)|captured|liberated)\b/i],
  ["protest", /\b(protests?|protesters|demonstrat(ion|ions|ors)|rall(y|ies)|riots?|strikes? by workers|general strike)\b/i],
];

/** The kind of report named earliest in the text, or null */
export function reportKind(text: string): ReportKind | null {
  let best: [ReportKind, number] | null = null;
  for (const [kind, re] of KIND_RE) {
    const m = re.exec(text);
    if (m && (!best || m.index < best[1])) best = [kind, m.index];
  }
  return best?.[0] ?? null;
}
