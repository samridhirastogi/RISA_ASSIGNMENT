"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRightLeft, Check, ListPlus } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ChartTip, PageTitle, Swatch, VerdictBadge } from "@/components/ui";
import { api, campaignColor, inr, num, pct, VERDICT_STYLE } from "@/lib/client";

function taskFromInsight(c: any, m: any) {
  const eff = `${m.phase === "pre_event" ? "₹/confirmed reg" : "₹/verified attendee"} ${inr(c.efficiency.value)} = ${c.efficiency.ratio}× blended ${inr(c.efficiency.blended)}`;
  const bn = c.bottleneck ? ` Bottleneck: ${c.bottleneck.stage} ${pct(c.bottleneck.value)} vs ${pct(c.bottleneck.blended)}.` : "";
  const map: Record<string, [string, string]> = {
    SCALE: [`Scale ${c.campaign_name}: add budget in a 7-day test`, `Raise budget ~20% for 7 days; keep scaling while marginal ₹/reg stays ≤ 1.0× blended.`],
    FIX: [`Fix ${c.campaign_name}: ${c.bottleneck ? c.bottleneck.stage : "efficiency"}`, `Run a change on the weakest stage; re-check in 7 days. Stop if still ≥ 2× blended.`],
    STOP: [`Stop / reallocate ${c.campaign_name}`, `Pause prospecting spend; move budget to SCALE campaigns; keep only retargeting if marginal cost justifies it.`],
    MAINTAIN: [`Review ${c.campaign_name} weekly`, `Within normal band. Monitor momentum and cost per registration.`],
    TOO_EARLY: [`Collect evidence for ${c.campaign_name}`, `Not enough data. Set a minimum test (₹5k / 25 registrations) before judging.`],
    PAUSED: [`Decide on paused ${c.campaign_name}`, `Confirm whether to restart or formally stop.`],
  };
  const [title, action] = map[c.verdict];
  return { title, description: action, campaign_id: c.campaign_id, owner_name: c.owner_name, priority: c.verdict === "STOP" || c.verdict === "FIX" ? "high" : "medium", linked_insight: `${c.verdict}: ${eff}.${bn}` };
}

function addDays(d: string, n: number) { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

function Simulator({ m }: { m: any }) {
  const camps = m.campaigns;
  const [from, setFrom] = useState(camps.find((c: any) => c.verdict === "STOP" || c.verdict === "FIX")?.campaign_id ?? camps[0].campaign_id);
  const [to, setTo] = useState(camps.find((c: any) => c.verdict === "SCALE")?.campaign_id ?? camps[1].campaign_id);
  const [amount, setAmount] = useState(30000);
  const [res, setRes] = useState<any>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const run = async () => { setSaved(null); setRes(await api("/api/simulate", { method: "POST", json: { asOf: m.as_of, moves: [{ from, to, amount }] } })); };
  const toTask = async () => {
    const f = camps.find((c: any) => c.campaign_id === from), t = camps.find((c: any) => c.campaign_id === to);
    const r = await api("/api/tasks", { method: "POST", json: {
      title: `Reallocate ${inr(amount)} from ${f.campaign_name} to ${t.campaign_name}`,
      description: `Model: ${res.net_change >= 0 ? "+" : ""}${res.net_change} expected attendees (β=${res.beta}). Run as 2-week test; success = ${t.campaign_name} marginal ₹/reg ≤ 1.2× its current.`,
      campaign_id: to, owner_name: t.owner_name, priority: "high", source: "insight", due_date: addDays(m.as_of, 3),
      linked_insight: `Simulator: ${res.basis}. ${res.caveat}` } });
    setSaved(`Task #${r.id} created`);
  };
  return (
    <div className="card">
      <div className="flex items-center gap-2 card-title"><ArrowRightLeft className="h-4 w-4" aria-hidden />Budget reallocation simulator</div>
      <div className="card-sub mb-3">Attendees = a·spend^β per campaign, calibrated to each campaign&apos;s current efficiency (β = {m.settings.diminishing_returns_beta}, editable). This is a model, not evidence; test before committing.</div>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="text-xs text-zinc-500">Move from<select className="input mt-0.5 block" value={from} onChange={(e) => setFrom(e.target.value)}>{camps.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label className="text-xs text-zinc-500">to<select className="input mt-0.5 block" value={to} onChange={(e) => setTo(e.target.value)}>{camps.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label className="text-xs text-zinc-500">Amount ₹<input className="input mt-0.5 block w-28" type="number" step={5000} value={amount} onChange={(e) => setAmount(+e.target.value)} /></label>
        <button className="btn btn-primary" onClick={run} disabled={from === to}>Simulate</button>
      </div>
      {res && (
        <div className="mt-3">
          <div className={`text-sm font-medium ${res.net_change >= 0 ? "text-[#006c10]" : "text-[#a8211f]"}`}>
            Net change: {res.net_change >= 0 ? "+" : ""}{num(res.net_change)} expected attendees ({num(res.total_before)} → {num(res.total_after)})
          </div>
          <table className="mt-2 w-full text-sm">
            <thead><tr className="border-b border-zinc-200"><th className="th">Campaign</th><th className="th text-right">Spend</th><th className="th text-right">Attendees</th><th className="th text-right">Δ</th><th className="th text-right" title="Approx. cost of the next attendee at current spend">Marginal ₹/att.</th></tr></thead>
            <tbody>
              {res.rows.filter((r: any) => r.spend_before !== r.spend_after).map((r: any) => (
                <tr key={r.campaign_id} className="border-b border-zinc-100">
                  <td className="td">{r.campaign_name}</td>
                  <td className="td text-right tabular-nums">{inr(r.spend_before)} → {inr(r.spend_after)}</td>
                  <td className="td text-right tabular-nums">{num(r.attendees_before)} → {num(r.attendees_after)}</td>
                  <td className="td text-right tabular-nums">{r.delta >= 0 ? "+" : ""}{num(r.delta)}</td>
                  <td className="td text-right tabular-nums">{inr(r.marginal_cost_per_attendee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1 text-xs text-zinc-500">{res.basis}. {res.warnings.join(" ")}</div>
          <button className="btn btn-ghost mt-2" onClick={toTask}><ListPlus className="h-4 w-4" />Turn into a task</button>
          {saved && <span className="ml-2 text-xs text-[#006c10]">{saved}</span>}
        </div>
      )}
    </div>
  );
}

export default function Decide() {
  const { metrics: m, refresh } = useApp();
  const [created, setCreated] = useState<Record<string, number>>({});
  if (!m) return null;
  const pre = m.phase === "pre_event";
  const groups = ["SCALE", "MAINTAIN", "FIX", "STOP", "TOO_EARLY", "PAUSED"].map((v) => ({ v, items: m.campaigns.filter((c: any) => c.verdict === v) })).filter((g) => g.items.length);
  const effData = [...m.campaigns].filter((c: any) => c.efficiency.value != null).sort((a: any, b: any) => a.efficiency.value - b.efficiency.value)
    .map((c: any) => ({ name: c.campaign_name, id: c.campaign_id, value: Math.round(c.efficiency.value) }));
  const stageKeys = m.campaigns[0]?.stageGaps.map((s: any) => s.stage) ?? [];
  const createTask = async (c: any) => {
    const r = await api("/api/tasks", { method: "POST", json: { ...taskFromInsight(c, m), source: "insight", due_date: addDays(m.as_of, 3) } });
    setCreated((x) => ({ ...x, [c.campaign_id]: r.id }));
    refresh();
  };
  const heat = (g: number | null) => {
    if (g == null) return { background: "#f4f4f5" };
    const a = Math.min(1, Math.abs(g) / 0.5);
    return g < 0 ? { background: `rgba(236,70,71,${0.12 + a * 0.6})` } : { background: `rgba(37,125,224,${0.08 + a * 0.45})` };
  };

  return (
    <div className="space-y-4">
      <PageTitle title="Diagnose & Decide" sub={`What to scale, fix or stop. The rules use ${pre ? "cost per confirmed registration (attendance isn't known yet)" : "cost per verified attendee"} vs the blended ${inr(m.blended.efficiency_value)}.`} />

      <div className="card text-xs text-zinc-600">
        <b className="text-zinc-800">Decision rules</b> (same thresholds as the strategy deck; the AI copilot uses them too):
        Scale ≤ {m.rules.scaleRatio}× blended · Fix ≥ {m.rules.fixRatio}× (or a bottleneck stage ≥ {m.rules.stageGapRel * 100}% below blended while above 1×) · Stop ≥ {m.rules.stopRatio}× ·
        Too early if spend &lt; ₹{num(m.rules.minSpendInr)} and &lt; {m.rules.minRegistrations} registrations.
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {groups.map((g) => (
          <div key={g.v} className="card">
            <div className="mb-2 flex items-center justify-between"><VerdictBadge v={g.v} /><span className="text-xs text-zinc-500">{VERDICT_STYLE[g.v].hint}</span></div>
            <div className="space-y-2">
              {g.items.map((c: any) => (
                <div key={c.campaign_id} className="rounded-lg border border-zinc-200 p-2.5">
                  <div className="flex items-center gap-2 text-sm font-medium"><Swatch color={campaignColor(c.campaign_id)} />{c.campaign_name}</div>
                  <ul className="mt-1 space-y-0.5 text-xs text-zinc-600">{c.reasons.map((r: string) => <li key={r}>• {r}</li>)}</ul>
                  {created[c.campaign_id] ? (
                    <div className="mt-1.5 flex items-center gap-1 text-xs text-[#006c10]"><Check className="h-3 w-3" />Task #{created[c.campaign_id]} created</div>
                  ) : (
                    <button onClick={() => createTask(c)} className="mt-1.5 flex items-center gap-1 text-xs text-[#1757ac] hover:underline"><ListPlus className="h-3 w-3" />Create task from this insight</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <div className="card">
          <div className="card-title">{pre ? "Cost per confirmed registration" : "Cost per verified attendee"} by campaign</div>
          <div className="card-sub mb-2">Dashed line = blended {inr(m.blended.efficiency_value)}. Lower is better.</div>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={effData} layout="vertical" margin={{ left: 30, right: 30 }}>
                <CartesianGrid stroke="#e7e7e7" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#666" }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: "#444" }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTip fmt={inr} />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <ReferenceLine x={Math.round(m.blended.efficiency_value)} stroke="#666" strokeDasharray="4 4" />
                <Bar isAnimationActive={false} dataKey="value" name="₹ per outcome" radius={[0, 4, 4, 0]} barSize={16}>
                  {effData.map((d) => <Cell key={d.id} fill={campaignColor(d.id)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card overflow-x-auto">
          <div className="card-title">Where is each funnel leaking? (stage rate vs blended)</div>
          <div className="card-sub mb-2">Red = worse than the average campaign at that stage, blue = better. Hover for exact rates.</div>
          <table className="w-full text-xs">
            <thead><tr><th className="th">Campaign</th>{stageKeys.map((s: string) => <th key={s} className="th whitespace-normal text-center">{s}</th>)}</tr></thead>
            <tbody>
              {m.campaigns.map((c: any) => (
                <tr key={c.campaign_id}>
                  <td className="td text-xs">{c.campaign_name}</td>
                  {c.stageGaps.map((s: any) => (
                    <td key={s.stage} className="p-0.5">
                      <div title={`${s.stage}: ${pct(s.value)} vs blended ${pct(s.blended)}`} className="rounded px-1 py-1.5 text-center tabular-nums text-zinc-900" style={heat(s.relGap)}>
                        {s.relGap == null ? "—" : `${s.relGap > 0 ? "+" : ""}${Math.round(s.relGap * 100)}%`}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 text-xs text-zinc-500">
            Leakage this snapshot: {num(m.totals.identified - m.totals.registered)} identified people never registered · {num(m.totals.status.cancelled)} cancelled · {num(m.totals.status.waitlisted)} waitlisted
            {!pre && <> · {num(m.totals.confirmed - m.totals.attendees)} confirmed no-shows</>}.
          </div>
        </div>
      </div>

      <Simulator m={m} />
    </div>
  );
}
