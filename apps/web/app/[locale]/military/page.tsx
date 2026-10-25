import { redirect } from "next/navigation";
import { legacyMapLink } from "@/lib/legacyMapLink";

// merged into the live map; old links and bookmarks keep working
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  redirect(legacyMapLink(locale, "military", query));
}
