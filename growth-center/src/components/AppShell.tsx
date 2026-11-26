"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Bot, CalendarClock, Database, LayoutDashboard, ListChecks, Megaphone, Scale } from "lucide-react";
import { AppProvider, useApp } from "./AppContext";
import { Copilot } from "./Copilot";
import { fmtDate } from "@/lib/client";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard, sub: "Measure" },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone, sub: "Measure · Manage" },
  { href: "/decide", label: "Diagnose & Decide", icon: Scale, sub: "Diagnose · Decide" },
  { href: "/tasks", label: "Tasks & Actions", icon: ListChecks, sub: "Execute" },
  { href: "/data", label: "Data & Settings", icon: Database, sub: "Edit source data" },
];

function Clock() {
  const { metrics, asOf, setAsOf } = useApp();
  if (!metrics) return null;
  const min = metrics.event.history_start, max = metrics.event.history_end;
  const presets = [
    { label: "Latest", d: null },
    { label: "Mid-campaign", d: "2025-03-10" },
    { label: "Event eve", d: "2025-04-11" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <CalendarClock className="h-4 w-4 text-zinc-500" aria-hidden />
      <label htmlFor="asof" className="text-zinc-600">Campaign clock (as of end of day)</label>
      <input
        id="asof" type="date" min={min} max={max} value={asOf ?? metrics.as_of}
        onChange={(e) => setAsOf(e.target.value || null)}
        className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm tabular-nums"
      />
      <div className="flex gap-1">
        {presets.map((p) => (
          <button key={p.label} onClick={() => setAsOf(p.d)}
            className={`rounded-md px-2 py-1 text-xs ring-1 ring-zinc-200 hover:bg-zinc-100 ${(asOf ?? null) === p.d ? "bg-zinc-900 text-white hover:bg-zinc-800" : "bg-white"}`}>
            {p.label}
          </button>
        ))}
      </div>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${metrics.phase === "pre_event" ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-800"}`}>
        {metrics.phase === "pre_event" ? `Pre-event · ${metrics.projection.days_to_event} days to go` : metrics.phase === "event" ? "Event in progress" : "Post-event (actuals)"}
      </span>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [chatOpen, setChatOpen] = useState(true);
  const { metrics, error } = useApp();
  useEffect(() => {
    if (window.innerWidth < 1100) setChatOpen(false);
  }, []);
  return (
    <div className="flex h-screen overflow-hidden bg-[#f7f7f8] text-zinc-900">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="px-4 py-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#257de0]" aria-hidden />
            <div>
              <div className="text-sm font-semibold leading-tight">CampusFest</div>
              <div className="text-xs text-zinc-500">Growth Center · Attendees</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href}
                className={`flex items-start gap-2 rounded-md px-3 py-2 text-sm ${active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}>
                <n.icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  <span className="block leading-tight">{n.label}</span>
                  <span className={`block text-[11px] ${active ? "text-zinc-300" : "text-zinc-400"}`}>{n.sub}</span>
                </span>
              </Link>
            );
          })}
        </nav>
        <div className="space-y-1 border-t border-zinc-200 px-4 py-3 text-[11px] text-zinc-500">
          {metrics && (
            <>
              <div>Event: {fmtDate(metrics.event.starts)}–{fmtDate(metrics.event.ends)} 2025</div>
              <div>Data: {fmtDate(metrics.event.history_start)} – {fmtDate(metrics.event.history_end)}</div>
              <div>DB: {metrics.db_kind === "postgres" ? "Postgres (Supabase)" : "Embedded Postgres (PGlite)"}</div>
            </>
          )}
          <div>Synthetic dataset provided by RISA</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-2.5">
          <Clock />
          <button onClick={() => setChatOpen((o) => !o)}
            className="flex items-center gap-2 rounded-md bg-[#257de0] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#1b64be]">
            <Bot className="h-4 w-4" aria-hidden /> {chatOpen ? "Hide copilot" : "AI Growth Copilot"}
          </button>
        </header>
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto px-5 py-5">
            {error && <div className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">Failed to load metrics: {error}</div>}
            {children}
          </main>
          {chatOpen && (
            <aside className="fixed inset-0 z-40 flex w-full flex-col border-l border-zinc-200 bg-white lg:static lg:z-auto lg:w-[430px] lg:shrink-0">
              <Copilot onClose={() => setChatOpen(false)} />
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
