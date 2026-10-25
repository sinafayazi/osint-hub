/** Replace {name} placeholders */
export function fmt(s: string, vars: Record<string, string | number> = {}) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

/** Numbers always use Latin digits (also on the Persian site); `locale` is kept so callers don't change */
export function num(n: number, _locale?: string) {
  return n.toLocaleString("en-US");
}

export function ago(iso: string, d: { now: string; m: string; h: string; d: string }, locale: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return d.now;
  if (mins < 60) return fmt(d.m, { n: num(mins, locale) });
  if (mins < 48 * 60) return fmt(d.h, { n: num(Math.round(mins / 60), locale) });
  return fmt(d.d, { n: num(Math.round(mins / 1440), locale) });
}

export function fillTemplate(tpl: string, q: string) {
  return tpl.replaceAll("{q}", encodeURIComponent(q.trim()));
}
