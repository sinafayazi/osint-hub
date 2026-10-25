import { redirect } from "next/navigation";
import { legacyMapLink } from "@/lib/legacyMapLink";

// merged into the live map; old links and bookmarks keep working
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(legacyMapLink(locale, "iran", {}));
}
