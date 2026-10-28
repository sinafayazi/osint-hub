// GeoConfirmed's CSV export: ';'-separated, fields may be quoted with "" escapes and line breaks
export type Verified = {
  id: string; conflict: string; date: string; faction: string; origin: string; lat: number; lon: number; place: string;
  description: string; sources: string[]; geolocation: string; equipment: string; units: string;
};

export function parseCsv(text: string, sep = ";"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === sep) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const links = (s: string) => s.split(/,\s*/).map((x) => x.trim()).filter((x) => /^https?:\/\//.test(x));

/** Dated, geolocated events only: undated rows are reference sites (bases, plants), not events */
export function toVerified(csv: string): Verified[] {
  const [head, ...rows] = parseCsv(csv);
  if (!head) return [];
  const col = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  const get = (r: string[], k: string) => (r[col[k]] ?? "").trim();
  return rows.flatMap((r) => {
    const lat = Number(get(r, "Latitude")), lon = Number(get(r, "Longitude")), date = get(r, "Date");
    if (!date || !get(r, "Id") || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return [];
    return [{
      id: get(r, "Id"), conflict: get(r, "Conflict"), date, faction: get(r, "Faction"), origin: get(r, "Origin"), lat, lon,
      // "8GWG2V85+CC Pervomais'k, Mykolaiv Oblast, Ukraine": drop the plus code
      place: get(r, "PlusCode").replace(/^\S*\+\S*\s*/, ""),
      description: get(r, "Description"), sources: links(get(r, "Source")), geolocation: links(get(r, "Geolocation"))[0] ?? "",
      equipment: [get(r, "Equipment"), get(r, "EquipmentItems")].filter(Boolean).join(" · "), units: [get(r, "Units"), get(r, "OrbatUnits")].filter(Boolean).join(" · "),
    }];
  });
}
