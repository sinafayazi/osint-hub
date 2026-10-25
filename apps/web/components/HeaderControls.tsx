"use client";
import { Moon, Sun, Monitor } from "lucide-react";
import { usePrefs } from "./Prefs";

export function ModeToggle({ labels }: { labels: { guided: string; expert: string; label: string } }) {
  const { mode, setMode } = usePrefs();
  return (
    <div role="radiogroup" aria-label={labels.label} className="flex rounded-lg border border-border bg-surface-2 p-0.5 text-xs">
      {(["guided", "expert"] as const).map((m) => (
        <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
          className={`rounded-md px-2.5 py-1 font-medium ${mode === m ? "bg-surface text-text shadow-sm" : "text-muted"}`}>
          {labels[m]}
        </button>
      ))}
    </div>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = usePrefs();
  const next = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  return (
    <button onClick={() => setTheme(next)} aria-label={`Theme: ${theme}`} title={`Theme: ${theme}`}
      className="rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-text">
      <Icon size={16} />
    </button>
  );
}
