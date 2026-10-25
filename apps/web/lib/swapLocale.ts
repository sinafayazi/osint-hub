// Client-safe.
/** The same page in the other language, with its settings kept ("/fa/map?r=iran" → "/en/map?r=iran") */
export function swapLocale(path: string, search: string, to: "en" | "fa") {
  return `${path.replace(/^\/(en|fa)(?=\/|$)/, `/${to}`) || `/${to}`}${search}`;
}
