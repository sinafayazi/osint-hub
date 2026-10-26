import { batchChunked, getDb } from "@osint/db";

const URL = "https://data.opensanctions.org/datasets/latest/sanctions/targets.simple.csv";

/** RFC 4180 CSV: quoted fields may contain commas, "" escapes and newlines */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// note: no column may be named "sanctions": in FTS5 the table name is itself a hidden column
/** Download OpenSanctions (sanctions collection) and rebuild the full-text index; the old index stays until the new one is complete */
export async function updateSanctions(log = console.log) {
  const res = await fetch(URL, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`OpenSanctions HTTP ${res.status}`);
  const [header, ...rows] = parseCsv(await res.text());
  const col = (n: string) => header.indexOf(n);
  const idx = ["id", "schema", "name", "aliases", "birth_date", "countries", "identifiers", "sanctions", "dataset"].map(col);
  if (idx.includes(-1) || rows.length < 10_000) throw new Error(`unexpected file (${rows.length} rows, header ${header.join(",")})`);

  const db = await getDb();
  await db.executeMultiple(`DROP TABLE IF EXISTS sanctions_new;
    CREATE VIRTUAL TABLE sanctions_new USING fts5(name, aliases, identifiers, id UNINDEXED, schema UNINDEXED, birth_date UNINDEXED,
      countries UNINDEXED, programs UNINDEXED, dataset UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');`);
  await batchChunked(rows.filter((r) => r.length >= header.length).map((r) => ({
    sql: `INSERT INTO sanctions_new (id, schema, name, aliases, birth_date, countries, identifiers, programs, dataset) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: idx.map((i) => r[i]),
  })));
  await db.batch(["DROP TABLE IF EXISTS sanctions", "ALTER TABLE sanctions_new RENAME TO sanctions"], "write");
  log(`sanctions: indexed ${rows.length} entries`);
}
