"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePrefs } from "./Prefs";

type NavLink = { href: string; label: string; expert?: boolean };

/** Header links with the current page highlighted; expert-only links appear in Expert mode */
export function NavLinks({ links: all }: { links: NavLink[] }) {
  const path = usePathname();
  const { mode } = usePrefs();
  const links = all.filter((l) => !l.expert || mode === "expert");
  return (
    <nav className="hidden items-center gap-1 rounded-xl border border-border bg-surface/60 p-1 text-sm lg:flex">
      {links.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 transition-colors ${active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-text"}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
