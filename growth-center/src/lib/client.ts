"use client";

export async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

const nf = new Intl.NumberFormat("en-IN");
export const num = (x: number | null | undefined) => (x == null || !isFinite(x) ? "—" : nf.format(Math.round(x)));
export const inr = (x: number | null | undefined) => (x == null || !isFinite(x) ? "—" : `₹${nf.format(Math.round(x))}`);
export const pct = (x: number | null | undefined, d = 1) => (x == null || !isFinite(x) ? "—" : `${(x * 100).toFixed(d)}%`);
export const compact = (x: number | null | undefined) => {
  if (x == null || !isFinite(x)) return "—";
  if (Math.abs(x) >= 1e5) return `${(x / 1e5).toFixed(x >= 1e6 ? 1 : 2)}L`;
  if (Math.abs(x) >= 1e3) return `${(x / 1e3).toFixed(1)}k`;
  return String(Math.round(x));
};
export const fmtDate = (d?: string | null) => {
  if (!d) return "—";
  const dt = new Date(d.slice(0, 10) + "T00:00:00Z");
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** Fixed categorical order (validated palette, slot order = CVD-safety). Colour follows the campaign id, never rank. */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const campaignColor = (id: string) => {
  const n = parseInt(id.replace(/\D/g, ""), 10);
  return Number.isFinite(n) && n >= 1 ? SERIES[(n - 1) % SERIES.length] : "#8a8a8a";
};

export const VERDICT_STYLE: Record<string, { label: string; icon: string; cls: string; hint: string }> = {
  SCALE: { label: "Scale", icon: "▲", cls: "bg-[#e6f6e8] text-[#006c10] ring-[#0aac23]/40", hint: "Efficient — add budget" },
  MAINTAIN: { label: "Maintain", icon: "●", cls: "bg-zinc-100 text-zinc-700 ring-zinc-300", hint: "Within normal band" },
  FIX: { label: "Fix", icon: "◆", cls: "bg-[#fff4d6] text-[#7a5200] ring-[#fbb315]/60", hint: "Change the weak stage" },
  STOP: { label: "Stop", icon: "■", cls: "bg-[#fde8e8] text-[#a8211f] ring-[#dc3c3d]/40", hint: "Cut / reallocate" },
  TOO_EARLY: { label: "Too early", icon: "…", cls: "bg-sky-50 text-sky-800 ring-sky-200", hint: "Insufficient evidence" },
  PAUSED: { label: "Paused", icon: "II", cls: "bg-zinc-100 text-zinc-500 ring-zinc-300", hint: "Not running" },
};
