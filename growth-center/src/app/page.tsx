"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ChartTip, PageTitle, Progress, VerdictBadge } from "@/components/ui";
import { compact, fmtDate, inr, num, pct } from "@/lib/client";

function Kpi({ label, actual, goal, sub, money }: { label: string; actual: number; goal: number; sub?: string; money?: boolean }) {
  const p = goal ? actual / goal : 0;
  return (
    <div className="card">
      <div className="card-sub">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold">{money ? inr(actual) : num(actual)}</span>
        <span className="text-xs text-zinc-500">of {money ? inr(goal) : num(goal)}</span>
      </div>
      <div className="mt-2"><Progress value={actual} goal={goal} label={`${label} progress`} /></div>
      <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
        <span>{(p * 100).toFixed(0)}% of goal</span>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

export default function Overview() {
  const { metrics: m, loading } = useApp();
  if (!m) return <div className="text-sm text-zinc-500">{loading ? "Loading campaign data… (first boot seeds the database, ~10s)" : ""}</div>;
  const t = m.vsTarget, T = m.totals, pre = m.phase === "pre_event";
  const funnel = m.funnel.filter((f: any) => f.value != null);
  const maxF = funnel[0]?.value || 1;
  const weekly = m.weekly.map((w: any) => ({ ...w, label: fmtDate(w.week) }));
  const ranked = [...m.campaigns].sort((a: any, b: any) => (a.efficiency.ratio ?? 9) - (b.efficiency.ratio ?? 9));

  return (
    <div className="space-y-4">
      <PageTitle
        title="Overview — are we on track?"
        sub={`${m.event.name} · target plan in effect: "${m.target_version}" (from ${fmtDate(m.target_effective_at)}) · snapshot as of ${fmtDate(m.as_of)} ${m.as_of.slice(0, 4)}`}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Unique verified external visitors" actual={t.visitors.actual} goal={t.visitors.goal}
          sub={pre ? `projected ${num(m.projection.projected_visitors)}*` : `${num(T.walk_in_visitors)} walk-ins`} />
        <Kpi label="Registered external people" actual={t.registrations.actual} goal={t.registrations.goal}
          sub={pre ? `projected ${num(m.projection.projected_registrations)}*` : `${num(T.status.confirmed)} confirmed`} />
        <Kpi label="Identified external people" actual={t.identified.actual} goal={t.identified.goal} sub={`${num(T.identified_walk_in)} walk-in identities`} />
        <Kpi label="Marketing spend vs budget" actual={t.budget.actual} goal={t.budget.goal} money
          sub={pre ? `projected ${inr(m.projection.projected_spend)}*` : `${inr(m.blended.costs.perAttendee)} / attendee`} />
      </div>

      {pre && (
        <div className="card border-sky-200 bg-sky-50/50">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden />
            <div className="text-sm">
              <div className="font-medium text-sky-900">
                Projection to event day ({m.projection.days_to_event} days left): {num(m.projection.projected_registrations)} registrations
                vs goal {num(t.registrations.goal)} → {num(m.projection.projected_visitors)} visitors vs goal {num(t.visitors.goal)}.
              </div>
              <div className="mt-1 text-sky-900/80">
                Current pace {m.projection.registrations_run_rate_per_day}/day; goal needs <b>{m.projection.required_registrations_per_day}/day</b>.
                *Assumption-based: {m.projection.assumptions.showup} {m.projection.assumptions.walkins} Edit assumptions in Data & Settings.
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="card xl:col-span-3">
          <div className="card-title">Acquisition funnel</div>
          <div className="card-sub mb-3">Step conversion shown at right. The top three stages are anonymous platform events, not unique people.</div>
          <div className="space-y-1.5">
            {funnel.map((f: any, i: number) => {
              const prev = i ? funnel[i - 1].value : null;
              const anon = f.kind === "anonymous events";
              const w = Math.max(2, Math.sqrt(f.value / maxF) * 100);
              return (
                <div key={f.stage} className="grid grid-cols-[130px_1fr_88px] items-center gap-2 text-sm">
                  <div className="text-zinc-700">{f.stage}</div>
                  <div className="relative h-6" title={f.kind}>
                    <div className="h-full rounded-[4px]" style={{ width: `${w}%`, background: anon ? "#b6d5f8" : "#257de0" }} />
                    <span className={`absolute inset-y-0 flex items-center text-xs font-medium tabular-nums ${w > 18 ? "left-2 " + (anon ? "text-zinc-900" : "text-white") : "text-zinc-900"}`}
                      style={w > 18 ? undefined : { left: `calc(${w}% + 6px)` }}>{num(f.value)}</span>
                  </div>
                  <div className="text-right text-xs tabular-nums text-zinc-500">{prev ? `${pct(f.value / prev)} of prev` : ""}</div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 text-xs text-zinc-500">
            Bar length uses a square-root scale so lower stages stay readable. Visitors total {num(T.unique_verified_visitors)} = {num(T.visitors_from_campaigns)} campaign-attributed + {num(T.walk_in_visitors)} walk-ins.
            {!pre && <> Show-up of confirmed registrants: <b>{pct(m.blended.rates.confirmedToAttended)}</b>; {num(T.visitors_both_days)} visitors came both days.</>}
          </div>
        </div>

        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between">
            <div className="card-title">Campaign verdicts</div>
            <Link href="/decide" className="flex items-center gap-1 text-xs text-[#1757ac] hover:underline">Diagnose <ArrowRight className="h-3 w-3" /></Link>
          </div>
          <div className="card-sub mb-2">Ranked by efficiency ({pre ? "cost per confirmed registration" : "cost per verified attendee"}) vs blended {inr(m.blended.efficiency_value)}.</div>
          <table className="w-full">
            <tbody>
              {ranked.map((c: any) => (
                <tr key={c.campaign_id} className="border-t border-zinc-100">
                  <td className="py-1.5 text-sm">{c.campaign_name}</td>
                  <td className="py-1.5 text-right text-sm tabular-nums">{inr(c.efficiency.value)}</td>
                  <td className="py-1.5 text-right text-xs tabular-nums text-zinc-500">{c.efficiency.ratio != null ? `${c.efficiency.ratio}×` : "—"}</td>
                  <td className="py-1.5 pl-2 text-right"><VerdictBadge v={c.verdict} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card">
          <div className="card-title">Cumulative registrations vs target pace</div>
          <div className="card-sub mb-2">Target pace = goal in effect spread linearly from campaign start to event day (an assumption, used for pacing only).</div>
          <div className="h-60">
            <ResponsiveContainer>
              <LineChart data={weekly} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#e7e7e7" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#666" }} tickLine={false} axisLine={{ stroke: "#c2c2c2" }} />
                <YAxis tick={{ fontSize: 11, fill: "#666" }} tickLine={false} axisLine={false} tickFormatter={compact} />
                <Tooltip content={<ChartTip fmt={num} />} />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                <Line isAnimationActive={false} name="Registered (cumulative)" dataKey="cum_registrations" stroke="#257de0" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line isAnimationActive={false} name="Target pace" dataKey="target_pace" stroke="#8a8a8a" strokeDasharray="4 4" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <div className="card-title">Weekly marketing spend</div>
          <div className="card-sub mb-2">Net posted spend (vendor credits are negative). Weeks start Monday.</div>
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={weekly} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#e7e7e7" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#666" }} tickLine={false} axisLine={{ stroke: "#c2c2c2" }} />
                <YAxis tick={{ fontSize: 11, fill: "#666" }} tickLine={false} axisLine={false} tickFormatter={compact} />
                <Tooltip content={<ChartTip fmt={inr} />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <Bar isAnimationActive={false} name="Spend" dataKey="spend" fill="#257de0" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center gap-2 card-title"><AlertTriangle className="h-4 w-4 text-[#b07800]" aria-hidden /> Data rules applied (what is excluded and why)</div>
        <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-zinc-600 md:grid-cols-2">
          <li>Duplicate import IDs removed: {m.exclusions.duplicate_ids_removed.filter((d: any) => d.duplicates_removed).map((d: any) => `${d.table_name} ${d.duplicates_removed}`).join(", ") || "none"}.</li>
          <li>Admissions by internal/staff/test people excluded: {num(m.exclusions.admitted_non_external_events)} events.</li>
          <li>Denied check-ins ignored: {num(m.exclusions.denied_events)} ({num(m.exclusions.denied_then_later_admitted_people)} of those people were later admitted and do count).</li>
          <li>Pending / unverified observations ignored: {num(m.exclusions.pending_or_unverified_events)}.</li>
          <li>Visitors seen only in manual logs (no scan): {num(T.visitors_manual_only)}. They count, because manual records are verified admissions.</li>
          <li>Reach ({compact(T.reach)}) and impressions are platform events. Summing them doesn&apos;t give unique people.</li>
        </ul>
      </div>
    </div>
  );
}
