import Link from "next/link";
import { Radar } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import { ModeToggle, ThemeToggle } from "./HeaderControls";
import { MobileNav } from "./MobileNav";
import { NavLinks } from "./NavLinks";
import { LangSwitch } from "./LangSwitch";

export function Header({ locale, t }: { locale: Locale; t: Dict }) {
  const other = locale === "en" ? "fa" : "en";
  const links = [
    { href: `/${locale}/map`, label: t.nav.map },
    { href: `/${locale}/tools`, label: t.nav.tools, expert: true },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/70 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
        <Link href={`/${locale}`} className="group flex items-center gap-2 font-bold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-accent to-accent-2 text-accent-fg shadow-[0_6px_18px_-6px_var(--accent)] transition-transform group-hover:rotate-12">
            <Radar size={18} />
          </span>
          <span className="ltr">{t.site.name}</span>
        </Link>
        <NavLinks links={links} />
        <div className="ms-auto flex items-center gap-2">
          <ModeToggle labels={t.mode} />
          <ThemeToggle />
          <LangSwitch to={other} label={t.nav.language} className="hidden rounded-lg border border-border bg-surface px-2.5 py-1 text-sm sm:block" />
          <MobileNav links={[...links, { href: `/${locale}/submit`, label: t.nav.submit }]} lang={{ to: other, label: t.nav.language }} />
        </div>
      </div>
    </header>
  );
}
