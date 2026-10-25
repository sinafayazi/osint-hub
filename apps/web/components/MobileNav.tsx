"use client";
import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { usePrefs } from "./Prefs";
import { LangSwitch } from "./LangSwitch";
import type { Locale } from "@/lib/i18n";

export function MobileNav({ links: all, lang }: { links: { href: string; label: string; expert?: boolean }[]; lang: { to: Locale; label: string } }) {
  const [open, setOpen] = useState(false);
  const { mode } = usePrefs();
  const links = all.filter((l) => !l.expert || mode === "expert");
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu" className="rounded-lg border border-border bg-surface p-1.5">
        {open ? <X size={18} /> : <Menu size={18} />}
      </button>
      {open && (
        <nav className="absolute inset-x-0 top-14 border-b border-border bg-surface p-2 shadow-lg">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-md px-3 py-2.5 hover:bg-surface-2">{l.label}</Link>
          ))}
          <LangSwitch to={lang.to} label={lang.label} className="block rounded-md px-3 py-2.5 hover:bg-surface-2" />
        </nav>
      )}
    </div>
  );
}
