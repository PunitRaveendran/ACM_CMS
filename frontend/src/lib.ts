import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

export const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "No date");
export const fmtDateTime = (s: string) => new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const isOverdue = (due: string | null, status: string) => !!due && status !== "DONE" && status !== "SUBMITTED" && new Date(due) < new Date();
export const toIso = (local: string) => (local ? new Date(local).toISOString() : null);
export const pretty = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w|\s\w/g, (c) => c.toUpperCase());

export const SIG_COLORS: Record<string, { bg: string; text: string; border: string; dot: string; hex: string }> = {
  "Artificial Intelligence": {
    bg: "bg-indigo-50 dark:bg-indigo-950/50",
    text: "text-indigo-700 dark:text-indigo-300",
    border: "border-indigo-200 dark:border-indigo-800/60",
    dot: "bg-indigo-500",
    hex: "#6366f1",
  },
  "Cyber Security": {
    bg: "bg-rose-50 dark:bg-rose-950/50",
    text: "text-rose-700 dark:text-rose-300",
    border: "border-rose-200 dark:border-rose-800/60",
    dot: "bg-rose-500",
    hex: "#ef4444",
  },
  "Web and App Development": {
    bg: "bg-emerald-50 dark:bg-emerald-950/50",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-200 dark:border-emerald-800/60",
    dot: "bg-emerald-500",
    hex: "#10b981",
  },
  "Game Dev (Glitch)": {
    bg: "bg-amber-50 dark:bg-amber-950/50",
    text: "text-amber-800 dark:text-amber-300",
    border: "border-amber-200 dark:border-amber-800/60",
    dot: "bg-amber-500",
    hex: "#f59e0b",
  },
};

export function getSigStyle(sigName?: string) {
  if (!sigName) {
    return {
      bg: "bg-slate-100 dark:bg-slate-800",
      text: "text-slate-700 dark:text-slate-300",
      border: "border-slate-200 dark:border-slate-700",
      dot: "bg-slate-400",
      hex: "#64748b",
    };
  }
  for (const [key, val] of Object.entries(SIG_COLORS)) {
    if (sigName.toLowerCase().includes(key.toLowerCase()) || key.toLowerCase().includes(sigName.toLowerCase())) {
      return val;
    }
  }
  return {
    bg: "bg-sky-50 dark:bg-sky-950/50",
    text: "text-sky-800 dark:text-sky-300",
    border: "border-sky-200 dark:border-sky-800/60",
    dot: "bg-sky-500",
    hex: "#0085ca",
  };
}

/** Load data and re-load on demand. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try { setData(await fn()); setError(null); }
    catch (e: any) { setError(e.message ?? "Something went wrong"); }
    finally { setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Run an action, toast failures, then run `after`. */
export async function act<T>(fn: () => Promise<T>, after?: (r: T) => void | Promise<void>, ok?: string) {
  try { const r = await fn(); if (ok) toast.success(ok); await after?.(r); return r; }
  catch (e: any) { toast.error(e.message ?? "Something went wrong"); }
}
