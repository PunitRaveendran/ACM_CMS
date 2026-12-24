import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
const KEY = "acm-theme";
const listeners = new Set<() => void>();

function initial(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* storage blocked: fall through */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

let current: Theme = initial();
const apply = (t: Theme) => document.documentElement.classList.toggle("dark", t === "dark");
apply(current);

export function setTheme(t: Theme) {
  current = t;
  apply(t);
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => current,
  );
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")];
}
