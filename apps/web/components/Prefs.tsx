"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Mode = "guided" | "expert";
type Theme = "system" | "light" | "dark";

const Ctx = createContext<{ mode: Mode; setMode: (m: Mode) => void; theme: Theme; setTheme: (t: Theme) => void }>({
  mode: "guided", setMode: () => {}, theme: "system", setTheme: () => {},
});

function read<T extends string>(k: string, fallback: T): T {
  try { return (localStorage.getItem(k) as T) ?? fallback; } catch { return fallback; }
}
function write(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch {}
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>("guided");
  const [theme, setThemeState] = useState<Theme>("system");

  useEffect(() => {
    setModeState(read<Mode>("osint.mode", "guided"));
    setThemeState(read<Theme>("osint.theme", "system"));
  }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "system") el.removeAttribute("data-theme");
    else el.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <Ctx.Provider value={{
      mode, theme,
      setMode: (m) => { setModeState(m); write("osint.mode", m); },
      setTheme: (t) => { setThemeState(t); write("osint.theme", t); },
    }}>
      {children}
    </Ctx.Provider>
  );
}
export const usePrefs = () => useContext(Ctx);

/** Render children only in one mode (Guided explains, Expert gets straight to it) */
export function ModeOnly({ mode, children }: { mode: Mode; children: ReactNode }) {
  return usePrefs().mode === mode ? <>{children}</> : null;
}
