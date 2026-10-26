import { timingSafeEqual } from "node:crypto";
import { notFound } from "next/navigation";
import { openSubmissions, closeSubmission } from "@osint/db";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

function authorized(token: string | undefined) {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected || !token) return false;
  const a = Buffer.from(token), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Moderation queue: /en/admin?token=ADMIN_TOKEN. English-only, operator-facing.
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!authorized(token)) notFound();

  async function close(formData: FormData) {
    "use server";
    if (!authorized(String(formData.get("token")))) return;
    await closeSubmission(Number(formData.get("id")));
    revalidatePath("/en/admin");
  }

  const items = await openSubmissions();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Moderation queue ({items.length})</h1>
      <p className="text-sm text-muted">Add accepted tools to data/tools/*.yaml; fix or remove broken ones there too.</p>
      <ul className="card divide-y divide-border">
        {items.length === 0 && <li className="p-4 text-muted">Nothing open.</li>}
        {items.map((s) => (
          <li key={s.id} className="flex flex-wrap items-start gap-3 p-4 text-sm">
            <span className={`chip ${s.kind === "broken" ? "text-bad" : "text-ok"}`}>{s.kind}</span>
            <div className="min-w-0 flex-1">
              {s.tool_id && <div className="font-mono">{s.tool_id}</div>}
              {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-accent">{s.url}</a>}
              {s.note && <p className="mt-1 whitespace-pre-wrap text-muted">{s.note}</p>}
              <div className="mt-1 text-xs text-muted">{s.created_at}</div>
            </div>
            <form action={close}>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="token" value={token} />
              <button className="btn btn-ghost !py-1 text-xs">Close</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
