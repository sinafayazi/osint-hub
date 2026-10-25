"use client";
import type { Locale } from "@/lib/i18n";
import { swapLocale } from "@/lib/swapLocale";


/**
 * A plain link with a full page load, on purpose: the language changes the whole page (direction, fonts, <html lang>),
 * and a client-side switch would keep the old ones and skip the theme script.
 */
export function LangSwitch({ to, label, className }: { to: Locale; label: string; className?: string }) {
  return (
    <a href={`/${to}`} hrefLang={to} className={className}
      onClick={(e) => { e.preventDefault(); window.location.assign(swapLocale(window.location.pathname, window.location.search, to)); }}>
      {label}
    </a>
  );
}
