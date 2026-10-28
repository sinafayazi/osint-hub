import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Inter, Vazirmatn, JetBrains_Mono } from "next/font/google";
import { LOCALES, isLocale, getDict, dir } from "@/lib/i18n";
import { Header } from "@/components/Header";
import { PrefsProvider } from "@/components/Prefs";
import { SITE_URL } from "@/lib/site";
import "../globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const vazir = Vazirmatn({ subsets: ["arabic", "latin"], variable: "--font-vazir" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-face" });

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDict(locale);
  return { metadataBase: new URL(SITE_URL), title: { default: t.site.title, template: `%s · ${t.site.name}` }, description: t.site.tagline,
    openGraph: { siteName: t.site.name, locale, type: "website" } };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  return (
    <html lang={locale} dir={dir(locale)} className={`${inter.variable} ${vazir.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* apply saved theme before paint */}
        {/* a plain inline script: it runs during page load, before paint; the language switch does a full load, so it's never re-created in the browser */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("osint.theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}` }} />
      </head>
      <body className="font-sans antialiased">
        <PrefsProvider>
          <Header locale={locale} t={t} />
          <main className="mx-auto max-w-7xl px-4 py-6 sm:py-8">{children}</main>
          <footer className="mx-auto max-w-7xl px-4 py-10 text-sm text-muted">
            <div className="flex flex-col gap-2 border-t border-border pt-6 sm:flex-row sm:justify-between">
              <span>{t.footer.privacy}</span>
            </div>
          </footer>
        </PrefsProvider>
      </body>
    </html>
  );
}
