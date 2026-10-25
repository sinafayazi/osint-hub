"use client";
import { useState } from "react";
import type { Dict } from "@/lib/i18n";

export function SuggestForm({ t }: { t: Dict }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("sending");
    const r = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "suggest", url: f.get("url"), note: f.get("note") }) });
    setState(r.ok ? "done" : "error");
  }
  if (state === "done") return <p className="card p-6 text-ok">{t.submit.thanks}</p>;
  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">{t.submit.url}
        <input name="url" type="url" required placeholder="https://" className="input ltr !text-start" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">{t.submit.note}
        <textarea name="note" rows={4} maxLength={1000} className="input" />
      </label>
      <button disabled={state === "sending"} className="btn btn-primary w-fit disabled:opacity-50">{t.submit.send}</button>
      {state === "error" && <p className="text-sm text-bad">Error — please try again.</p>}
    </form>
  );
}
