"use client";
import { useEffect, useState } from "react";
import { Check, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { PageTitle } from "@/components/ui";
import { api, inr, num } from "@/lib/client";

const NUMS = [
  ["impressions", "Impr."], ["clicks", "Clicks"], ["reported_reach", "Reach"], ["landing_page_sessions", "Sessions"],
  ["registration_starts", "Reg starts"], ["marketing_spend_inr", "Spend ₹"],
] as const;

function DailyRow({ r, onChanged }: { r: any; onChanged: () => void }) {
  const [v, setV] = useState<any>(r);
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  useEffect(() => setV(r), [r]);
  const dirty = NUMS.some(([k]) => String(v[k]) !== String(r[k])) || v.activity_date !== r.activity_date;
  const save = async () => {
    setState("saving");
    try {
      const body: any = { activity_date: v.activity_date };
      for (const [k] of NUMS) body[k] = v[k];
      await api(`/api/daily/${encodeURIComponent(r.activity_id)}`, { method: "PATCH", json: body });
      setState("saved"); onChanged();
    } catch (e: any) { setState(e.message); }
  };
  return (
    <tr className="border-b border-zinc-100">
      <td className="px-1 py-1 text-xs">{r.campaign_name}{r.origin === "manual" && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-800">manual</span>}</td>
      <td className="px-1 py-1"><input type="date" className="input w-32 py-0.5 text-xs" value={v.activity_date} onChange={(e) => setV({ ...v, activity_date: e.target.value })} aria-label="Date" /></td>
      {NUMS.map(([k]) => (
        <td key={k} className="px-1 py-1"><input type="number" className="input w-20 py-0.5 text-right text-xs tabular-nums" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-label={k} /></td>
      ))}
      <td className="whitespace-nowrap px-1 py-1 text-xs">
        {dirty ? <button className="btn btn-primary px-2 py-0.5 text-xs" onClick={save}>Save</button> : state === "saved" ? <span className="text-[#006c10]"><Check className="inline h-3 w-3" /> saved</span> : null}
        {state !== "idle" && state !== "saved" && state !== "saving" && <span className="text-red-700"> {state}</span>}
        <button title="Delete row" className="ml-1 rounded p-1 text-zinc-400 hover:bg-zinc-100" onClick={async () => { if (confirm("Delete this daily row?")) { await api(`/api/daily/${encodeURIComponent(r.activity_id)}`, { method: "DELETE" }); onChanged(); } }}><Trash2 className="h-3.5 w-3.5" /></button>
      </td>
    </tr>
  );
}

export default function DataPage() {
  const { metrics: m, refresh, tick } = useApp();
  const [rows, setRows] = useState<any[]>([]);
  const [camp, setCamp] = useState("");
  const [add, setAdd] = useState<any>({ campaign_id: "C01", activity_date: "2025-04-10", impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, marketing_spend_inr: 0 });
  const [assume, setAssume] = useState<any>({});
  const [tgt, setTgt] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { api(`/api/daily?limit=1000${camp ? `&campaign_id=${camp}` : ""}`).then(setRows); }, [camp, tick]);
  useEffect(() => { if (m) { setAssume(m.settings); const last = m.targets_history[m.targets_history.length - 1]; setTgt({ ...last, target_version: "", effective_at: m.as_of }); } }, [m?.data_version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return null;
  const flash = (s: string) => { setMsg(s); setTimeout(() => setMsg(null), 4000); };

  return (
    <div className="space-y-4">
      <PageTitle title="Data & Settings" sub="Change the underlying data and every metric, verdict, projection and copilot answer updates. All edits are saved to the database and logged." />
      {msg && <div className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</div>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="card">
          <div className="card-title">Model assumptions</div>
          <div className="card-sub mb-2">Used for pre-event projections and the simulator. They are not facts from the data.</div>
          {[
            ["showup_assumption", "Show-up rate of confirmed registrants (pre-event)", 0.01],
            ["walkin_share_assumption", "Walk-in share of visitors", 0.01],
            ["diminishing_returns_beta", "Diminishing-returns β (simulator)", 0.05],
          ].map(([k, label, step]) => (
            <label key={k as string} className="mb-2 block text-xs text-zinc-600">{label}
              <input type="number" step={step as number} className="input mt-0.5 block w-28" value={assume[k as string] ?? ""} onChange={(e) => setAssume({ ...assume, [k as string]: e.target.value })} />
            </label>
          ))}
          <button className="btn btn-primary" onClick={async () => {
            try { await api("/api/settings", { method: "PATCH", json: { showup_assumption: assume.showup_assumption, walkin_share_assumption: assume.walkin_share_assumption, diminishing_returns_beta: assume.diminishing_returns_beta } }); refresh(); flash("Assumptions saved."); } catch (e: any) { flash(e.message); }
          }}>Save assumptions</button>
          <div className="mt-2 text-xs text-zinc-500">For reference, the actual 2025 show-up of confirmed registrants was {m.phase !== "pre_event" ? `${(m.blended.rates.confirmedToAttended * 100).toFixed(1)}%` : "unknown at this clock date"}.</div>
        </div>

        <div className="card xl:col-span-2">
          <div className="card-title">Target plans (versioned)</div>
          <div className="card-sub mb-2">The plan in effect on a given date is the latest version whose effective date is on or before it.</div>
          <table className="mb-3 w-full text-sm">
            <thead><tr className="border-b border-zinc-200"><th className="th">Version</th><th className="th">Effective</th><th className="th text-right">Identified</th><th className="th text-right">Registrations</th><th className="th text-right">Visitors</th><th className="th text-right">Budget</th></tr></thead>
            <tbody>{m.targets_history.map((t: any) => (
              <tr key={t.target_version} className={`border-b border-zinc-100 ${t.target_version === m.target_version ? "bg-[#f3f8fe] font-medium" : ""}`}>
                <td className="td">{t.target_version}</td><td className="td tabular-nums">{t.effective_at}</td>
                <td className="td text-right tabular-nums">{num(+t.identified_external_people_goal)}</td><td className="td text-right tabular-nums">{num(+t.registration_goal)}</td>
                <td className="td text-right tabular-nums">{num(+t.unique_external_visitors_goal)}</td><td className="td text-right tabular-nums">{inr(+t.marketing_budget_inr)}</td>
              </tr>))}
            </tbody>
          </table>
          {tgt && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
              <input className="input md:col-span-2" placeholder="New version name" value={tgt.target_version} onChange={(e) => setTgt({ ...tgt, target_version: e.target.value })} aria-label="Version name" />
              <input className="input" type="date" value={String(tgt.effective_at).slice(0, 10)} onChange={(e) => setTgt({ ...tgt, effective_at: e.target.value })} aria-label="Effective date" />
              {["identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"].map((k) => (
                <input key={k} className="input" type="number" value={tgt[k]} onChange={(e) => setTgt({ ...tgt, [k]: e.target.value })} aria-label={k} title={k} />
              ))}
              <button className="btn btn-primary col-span-2 justify-center md:col-span-7 md:w-48" onClick={async () => {
                try { await api("/api/targets", { method: "POST", json: tgt }); refresh(); flash("Target version saved."); } catch (e: any) { flash(e.message); }
              }}><Plus className="h-4 w-4" />Add target version</button>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><div className="card-title">Daily campaign marketing data</div><div className="card-sub">Anonymous platform counts and net spend per campaign per day. Edit a cell and save, add a day, or delete a row.</div></div>
          <select className="input" value={camp} onChange={(e) => setCamp(e.target.value)} aria-label="Filter campaign"><option value="">All campaigns</option>{m.campaigns.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg bg-zinc-50 p-2">
          <select className="input text-xs" value={add.campaign_id} onChange={(e) => setAdd({ ...add, campaign_id: e.target.value })} aria-label="Campaign">{m.campaigns.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
          <input type="date" className="input text-xs" value={add.activity_date} onChange={(e) => setAdd({ ...add, activity_date: e.target.value })} aria-label="Date" />
          {NUMS.map(([k, l]) => <label key={k} className="text-[11px] text-zinc-500">{l}<input type="number" className="input block w-20 text-xs" value={add[k]} onChange={(e) => setAdd({ ...add, [k]: e.target.value })} /></label>)}
          <button className="btn btn-primary" onClick={async () => { try { await api("/api/daily", { method: "POST", json: add }); refresh(); flash("Daily row added. Analytics updated."); } catch (e: any) { flash(e.message); } }}><Plus className="h-4 w-4" />Add day</button>
        </div>
        <div className="mt-2 max-h-[480px] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-white"><tr className="border-b border-zinc-200"><th className="th">Campaign</th><th className="th">Date</th>{NUMS.map(([k, l]) => <th key={k} className="th text-right">{l}</th>)}<th className="th" /></tr></thead>
            <tbody>{rows.map((r) => <DailyRow key={r.activity_id} r={r} onChanged={refresh} />)}</tbody>
          </table>
        </div>
        <div className="mt-1 text-xs text-zinc-500">{num(rows.length)} rows shown · total spend in view {inr(rows.reduce((s, r) => s + Number(r.marketing_spend_inr), 0))}</div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card">
          <div className="card-title">Source data quality (at load)</div>
          <table className="mt-2 w-full text-sm">
            <thead><tr className="border-b border-zinc-200"><th className="th">Table</th><th className="th text-right">Raw rows</th><th className="th text-right">Loaded</th><th className="th text-right">Duplicate IDs removed</th></tr></thead>
            <tbody>{m.exclusions.duplicate_ids_removed.map((d: any) => (
              <tr key={d.table_name} className="border-b border-zinc-100"><td className="td">{d.table_name}</td><td className="td text-right tabular-nums">{num(d.raw_rows)}</td><td className="td text-right tabular-nums">{num(d.loaded_rows)}</td><td className="td text-right tabular-nums">{num(d.duplicates_removed)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-title">Reset demo data</div>
          <p className="mt-1 text-sm text-zinc-600">Reloads the original RISA Attendee Dataset and the seeded tasks. All edits, created tasks and the activity log are discarded.</p>
          <button className="btn btn-ghost mt-3 text-red-700" onClick={async () => {
            if (!confirm("Reset everything to the original dataset? This discards all changes.")) return;
            await api("/api/admin/reset", { method: "POST" }); refresh(); flash("Database reset to the original dataset.");
          }}><RotateCcw className="h-4 w-4" />Reset to original dataset</button>
        </div>
      </div>
    </div>
  );
}
