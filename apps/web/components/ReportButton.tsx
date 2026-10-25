"use client";
import { useState } from "react";
import { Flag } from "lucide-react";

export function ReportButton({ toolId, labels }: { toolId: string; labels: { report: string; reported: string } }) {
  const [done, setDone] = useState(false);
  async function report() {
    await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "broken", toolId }) });
    setDone(true);
  }
  return done ? <p className="text-sm text-ok">{labels.reported}</p> : (
    <button onClick={report} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-bad">
      <Flag size={14} /> {labels.report}
    </button>
  );
}
