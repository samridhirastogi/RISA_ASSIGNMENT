"use client";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus, Save } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ChartTip, PageTitle, Progress, Swatch, VerdictBadge } from "@/components/ui";
import { api, campaignColor, fmtDate, inr, num, pct } from "@/lib/client";

const COLS: { key: string; label: string; get: (c: any) => any; fmt: (v: any) => string; title?: string }[] = [
  { key: "spend", label: "Spend", get: (c) => c.spend, fmt: inr },
  { key: "budget", label: "Budget used", get: (c) => c.budget_used_pct, fmt: (v) => (v == null ? "—" : `${v}%`), title: "Spend / planned budget (planned budget is a simulated, editable allocation)" },
  { key: "clicks", label: "Clicks", get: (c) => c.clicks, fmt: num, title: "Anonymous click events" },
  { key: "ctr", label: "CTR", get: (c) => c.rates.ctr, fmt: (v) => pct(v, 2) },
  { key: "identified", label: "Identified", get: (c) => c.identified, fmt: num, title: "Distinct external people, first-touch attributed" },
  { key: "registered", label: "Registered", get: (c) => c.registered, fmt: num },
  { key: "id2reg", label: "Id→Reg", get: (c) => c.rates.identifiedToRegistered, fmt: (v) => pct(v, 0) },
  { key: "confirmed", label: "Confirmed", get: (c) => c.confirmed, fmt: num },
  { key: "attendees", label: "Attended", get: (c) => c.attendees, fmt: num, title: "Distinct verified external visitors" },
  { key: "showup", label: "Show-up", get: (c) => c.rates.confirmedToAttended, fmt: (v) => pct(v, 0), title: "Verified attendees / confirmed" },
  { key: "cpr", label: "₹/Reg", get: (c) => c.costs.perRegistration, fmt: inr },
  { key: "cpa", label: "₹/Attendee", get: (c) => c.costs.perAttendee, fmt: inr },
];

function NewCampaign({ team, onDone }: { team: any[]; onDone: () => void }) {
  const [f, setF] = useState<any>({ campaign_name: "", channel: "", owner_name: team[0]?.owner_name ?? "", budget_inr: 10000, status: "planned", objective: "" });
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    try { await api("/api/campaigns", { method: "POST", json: f }); onDone(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="card mb-4">
      <div className="card-title mb-2">New campaign</div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        <input className="input md:col-span-2" placeholder="Campaign name" value={f.campaign_name} onChange={(e) => setF({ ...f, campaign_name: e.target.value })} />
        <input className="input" placeholder="Channel (e.g. whatsapp)" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })} />
        <select className="input" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })}>{team.map((t) => <option key={t.owner_id}>{t.owner_name}</option>)}</select>
        <input className="input" type="number" placeholder="Budget ₹" value={f.budget_inr} onChange={(e) => setF({ ...f, budget_inr: e.target.value })} />
        <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option>planned</option><option>active</option></select>
        <input className="input col-span-2 md:col-span-5" placeholder="Objective / hypothesis" value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} />
        <button className="btn btn-primary justify-center" onClick={submit}><Plus className="h-4 w-4" />Create</button>
      </div>
      {err && <div className="mt-2 text-xs text-red-700">{err}</div>}
      <div className="mt-2 text-xs text-zinc-500">Add daily spend / clicks for it in Data & Settings. Analytics pick it up immediately.</div>
    </div>
  );
}

function Detail({ c, m, onSaved }: { c: any; m: any; onSaved: () => void }) {
  const [form, setForm] = useState<any>({});
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setForm({ status: c.status, budget_inr: c.budget_inr, owner_name: c.owner_name, notes: "" }); setMsg(null); }, [c.campaign_id, c.status, c.budget_inr, c.owner_name]);
  const save = async () => {
    try {
      const body: any = {};
      for (const k of ["status", "budget_inr", "owner_name"]) if (String(form[k]) !== String(c[k])) body[k] = form[k];
      if (form.notes) body.notes = form.notes;
      if (!Object.keys(body).length) return setMsg("No changes.");
      await api(`/api/campaigns/${c.campaign_id}`, { method: "PATCH", json: body });
      setMsg("Saved. Analytics refreshed.");
      onSaved();
    } catch (e: any) { setMsg(e.message); }
  };
  const stages = c.stageGaps.map((s: any) => ({ stage: s.stage.replace(" (CTR)", ""), Campaign: s.value != null ? +(s.value * 100).toFixed(1) : null, Blended: s.blended != null ? +(s.blended * 100).toFixed(1) : null }));
  const weekly = m.weekly.map((w: any) => ({ label: fmtDate(w.week), Registrations: w.byCampaign[c.campaign_id] ?? 0 }));
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swatch color={campaignColor(c.campaign_id)} />
          <span className="font-semibold">{c.campaign_name}</span>
          <span className="text-xs text-zinc-500">{c.campaign_id} · {c.channel} · owner {c.owner_name}</span>
        </div>
        <VerdictBadge v={c.verdict} />
      </div>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-zinc-700">{c.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
      <div className="mt-1 text-xs text-zinc-500">
        Last {c.momentum.window_days} days: {num(c.momentum.registrations_last)} registrations (prev {num(c.momentum.registrations_prev)}), spend {inr(c.momentum.spend_last)}, ₹/reg {inr(c.momentum.cpr_last)} (prev {inr(c.momentum.cpr_prev)}).
        Engaged (brochure/question): {num(c.engaged)} · opt-outs {num(c.optOuts)} · cancelled {num(c.cancelled)} · waitlisted {num(c.waitlisted)}.
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <div className="text-xs font-medium text-zinc-600">Stage conversion vs blended (%)</div>
          <div className="h-52">
            <ResponsiveContainer>
              <BarChart data={stages} layout="vertical" margin={{ left: 40, right: 10 }} barGap={2}>
                <CartesianGrid stroke="#e7e7e7" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#666" }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="stage" tick={{ fontSize: 10, fill: "#666" }} width={120} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTip fmt={(v: number) => `${v}%`} />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <Bar isAnimationActive={false} dataKey="Campaign" fill={campaignColor(c.campaign_id)} radius={[0, 4, 4, 0]} barSize={9} />
                <Bar isAnimationActive={false} dataKey="Blended" fill="#c2c2c2" radius={[0, 4, 4, 0]} barSize={9} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-3 text-xs text-zinc-600"><span className="flex items-center gap-1"><Swatch color={campaignColor(c.campaign_id)} />{c.campaign_name}</span><span className="flex items-center gap-1"><Swatch color="#c2c2c2" />Blended (all campaigns)</span></div>
        </div>
        <div>
          <div className="text-xs font-medium text-zinc-600">Weekly registrations</div>
          <div className="h-52">
            <ResponsiveContainer>
              <BarChart data={weekly} margin={{ left: -20, right: 5 }}>
                <CartesianGrid stroke="#e7e7e7" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#666" }} tickLine={false} axisLine={{ stroke: "#c2c2c2" }} />
                <YAxis tick={{ fontSize: 11, fill: "#666" }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTip fmt={num} />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <Bar isAnimationActive={false} dataKey="Registrations" fill={campaignColor(c.campaign_id)} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="mt-4 border-t border-zinc-100 pt-3">
        <div className="mb-2 text-xs font-medium text-zinc-600">Manage campaign</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <label className="text-xs text-zinc-500">Status
            <select className="input mt-0.5 w-full" value={form.status ?? ""} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {["active", "paused", "stopped", "planned"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-500">Planned budget ₹
            <input className="input mt-0.5 w-full" type="number" value={form.budget_inr ?? ""} onChange={(e) => setForm({ ...form, budget_inr: e.target.value })} />
          </label>
          <label className="text-xs text-zinc-500">Owner
            <select className="input mt-0.5 w-full" value={form.owner_name ?? ""} onChange={(e) => setForm({ ...form, owner_name: e.target.value })}>
              {m.team.map((t: any) => <option key={t.owner_id}>{t.owner_name}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-500">Note
            <input className="input mt-0.5 w-full" placeholder="Why this change?" value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <button className="btn btn-primary mt-4 justify-center" onClick={save}><Save className="h-4 w-4" />Save</button>
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
          <span className="w-40"><Progress value={c.spend} goal={c.budget_inr || 1} /></span>
          {inr(c.spend)} spent of {inr(c.budget_inr)} planned
          {msg && <span className="ml-3 text-zinc-800">{msg}</span>}
        </div>
      </div>
    </div>
  );
}

export default function Campaigns() {
  const { metrics: m, refresh } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "spend", dir: -1 });
  const [showNew, setShowNew] = useState(false);
  const rows = useMemo(() => {
    if (!m) return [];
    const col = COLS.find((c) => c.key === sort.key);
    return [...m.campaigns].sort((a, b) => ((col?.get(a) ?? -1e12) - (col?.get(b) ?? -1e12)) * sort.dir);
  }, [m, sort]);
  if (!m) return null;
  const cur = m.campaigns.find((c: any) => c.campaign_id === (sel ?? rows[0]?.campaign_id));
  const tot = m.totals;

  return (
    <div className="space-y-4">
      <PageTitle title="Campaigns" sub="Campaign-level KPIs, budget use and verdicts. Click a row to diagnose and manage it." right={<button className="btn btn-ghost" onClick={() => setShowNew((s) => !s)}><Plus className="h-4 w-4" />New campaign</button>} />
      {showNew && <NewCampaign team={m.team} onDone={() => { setShowNew(false); refresh(); }} />}
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead className="border-b border-zinc-200 bg-zinc-50">
            <tr>
              <th className="th">Campaign</th>
              {COLS.map((c) => (
                <th key={c.key} title={c.title} className="th cursor-pointer text-right hover:text-zinc-900" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : -1 }))}>
                  {c.label}{sort.key === c.key ? (sort.dir === -1 ? " ↓" : " ↑") : ""}
                </th>
              ))}
              <th className="th">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c: any) => (
              <tr key={c.campaign_id} onClick={() => setSel(c.campaign_id)} className={`cursor-pointer border-b border-zinc-100 hover:bg-zinc-50 ${cur?.campaign_id === c.campaign_id ? "bg-[#f3f8fe]" : ""}`}>
                <td className="td"><span className="flex items-center gap-2"><Swatch color={campaignColor(c.campaign_id)} /><span className="font-medium">{c.campaign_name}</span>{c.status !== "active" && <span className="text-xs text-zinc-400">({c.status})</span>}</span></td>
                {COLS.map((col) => <td key={col.key} className="td text-right tabular-nums">{col.fmt(col.get(c))}</td>)}
                <td className="td"><VerdictBadge v={c.verdict} /></td>
              </tr>
            ))}
            <tr className="bg-zinc-50 font-medium">
              <td className="td">All campaigns</td>
              <td className="td text-right tabular-nums">{inr(tot.spend)}</td><td className="td" />
              <td className="td text-right tabular-nums">{num(tot.clicks)}</td><td className="td text-right tabular-nums">{pct(m.blended.rates.ctr, 2)}</td>
              <td className="td text-right tabular-nums">{num(tot.identified)}</td><td className="td text-right tabular-nums">{num(tot.registered)}</td>
              <td className="td text-right tabular-nums">{pct(m.blended.rates.identifiedToRegistered, 0)}</td><td className="td text-right tabular-nums">{num(tot.confirmed)}</td>
              <td className="td text-right tabular-nums">{num(tot.attendees)}</td><td className="td text-right tabular-nums">{pct(m.blended.rates.confirmedToAttended, 0)}</td>
              <td className="td text-right tabular-nums">{inr(m.blended.costs.perRegistration)}</td><td className="td text-right tabular-nums">{inr(m.blended.costs.perAttendee)}</td><td className="td" />
            </tr>
          </tbody>
        </table>
        <div className="px-3 py-2 text-xs text-zinc-500">+ {num(tot.walk_in_visitors)} unattributed walk-in visitors (not in any campaign). Click a column header to sort.</div>
      </div>
      {cur && <Detail c={cur} m={m} onSaved={refresh} />}
    </div>
  );
}
