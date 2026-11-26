"use client";
import { useEffect, useMemo, useState } from "react";
import { Bot, Lightbulb, Pencil, Plus, Trash2, X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Empty, PageTitle } from "@/components/ui";
import { api, fmtDate } from "@/lib/client";

const STATUS = ["todo", "in_progress", "blocked", "done"];
const STATUS_LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", blocked: "Blocked", done: "Done" };
const PRIO_CLS: Record<string, string> = { high: "bg-[#fde8e8] text-[#a8211f]", medium: "bg-[#fff4d6] text-[#7a5200]", low: "bg-zinc-100 text-zinc-600" };

function TaskForm({ init, m, onSave, onCancel }: { init: any; m: any; onSave: (t: any) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<any>(init);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <div className="rounded-lg border border-[#257de0]/30 bg-[#f3f8fe] p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        <input className="input col-span-2 md:col-span-3" placeholder="Task title" value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} aria-label="Title" />
        <select className="input" value={f.campaign_id ?? ""} onChange={(e) => { const c = m.campaigns.find((x: any) => x.campaign_id === e.target.value); setF({ ...f, campaign_id: e.target.value, owner_name: f.owner_name || c?.owner_name }); }} aria-label="Campaign">
          <option value="">— cross-campaign —</option>
          {m.campaigns.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}
        </select>
        <select className="input" value={f.owner_name ?? ""} onChange={(e) => set("owner_name", e.target.value)} aria-label="Owner">
          <option value="">Unassigned</option>{m.team.map((t: any) => <option key={t.owner_id}>{t.owner_name}</option>)}
        </select>
        <input className="input" type="date" value={f.due_date ?? ""} onChange={(e) => set("due_date", e.target.value)} aria-label="Due date" />
        <select className="input" value={f.priority ?? "medium"} onChange={(e) => set("priority", e.target.value)} aria-label="Priority"><option>high</option><option>medium</option><option>low</option></select>
        <select className="input" value={f.status ?? "todo"} onChange={(e) => set("status", e.target.value)} aria-label="Status">{STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
        <input className="input col-span-2 md:col-span-4" placeholder="Description / success metric" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} aria-label="Description" />
      </div>
      {err && <div className="mt-1 text-xs text-red-700">{err}</div>}
      <div className="mt-2 flex gap-2">
        <button className="btn btn-primary" onClick={async () => { try { await onSave(f); } catch (e: any) { setErr(e.message); } }}>Save</button>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function Tasks() {
  const { metrics: m, tick, refresh } = useApp();
  const [tasks, setTasks] = useState<any[]>([]);
  const [log, setLog] = useState<any[]>([]);
  const [filter, setFilter] = useState({ status: "open", owner: "", campaign: "", source: "" });
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const load = async () => { setTasks(await api("/api/tasks")); setLog(await api("/api/activity?limit=60")); };
  useEffect(() => { load(); }, [tick]);

  const clock = m?.as_of ?? "";
  const shown = useMemo(() => tasks.filter((t) =>
    (filter.status === "all" || (filter.status === "open" ? t.status !== "done" : t.status === filter.status)) &&
    (!filter.owner || t.owner_name === filter.owner) && (!filter.campaign || t.campaign_id === filter.campaign) &&
    (!filter.source || t.source === filter.source)), [tasks, filter]);
  if (!m) return null;

  const counts = STATUS.map((s) => ({ s, n: tasks.filter((t) => t.status === s).length }));
  const overdue = tasks.filter((t) => t.status !== "done" && t.due_date && t.due_date < clock).length;
  const patch = async (id: number, body: any) => { await api(`/api/tasks/${id}`, { method: "PATCH", json: body }); await load(); };
  const del = async (id: number) => { if (confirm("Delete this task?")) { await api(`/api/tasks/${id}`, { method: "DELETE" }); await load(); } };

  return (
    <div className="space-y-4">
      <PageTitle title="Tasks & Actions" sub={`Execution tracker. Tasks come from the team, from insight cards, or from the AI copilot after you confirm them. Overdue is measured against the campaign clock (${fmtDate(clock)}).`}
        right={<button className="btn btn-primary" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New task</button>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {counts.map(({ s, n }) => (
          <button key={s} onClick={() => setFilter({ ...filter, status: s })} className={`card text-left ${filter.status === s ? "ring-2 ring-[#257de0]" : ""}`}>
            <div className="card-sub">{STATUS_LABEL[s]}</div><div className="text-xl font-semibold">{n}</div>
          </button>
        ))}
        <div className="card"><div className="card-sub">Overdue (open, due before clock)</div><div className={`text-xl font-semibold ${overdue ? "text-[#a8211f]" : ""}`}>{overdue}</div></div>
      </div>

      <div className="card">
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <select className="input" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} aria-label="Status filter">
            <option value="open">Open (not done)</option><option value="all">All statuses</option>{STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select className="input" value={filter.owner} onChange={(e) => setFilter({ ...filter, owner: e.target.value })} aria-label="Owner filter">
            <option value="">All owners</option>{m.team.map((t: any) => <option key={t.owner_id}>{t.owner_name}</option>)}
          </select>
          <select className="input" value={filter.campaign} onChange={(e) => setFilter({ ...filter, campaign: e.target.value })} aria-label="Campaign filter">
            <option value="">All campaigns</option>{m.campaigns.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}
          </select>
          <select className="input" value={filter.source} onChange={(e) => setFilter({ ...filter, source: e.target.value })} aria-label="Source filter">
            <option value="">Any source</option><option value="ai_copilot">AI copilot</option><option value="insight">Insight card</option><option value="manual">Manual</option><option value="seed">Seeded</option>
          </select>
        </div>

        {editing === "new" && <div className="mb-3"><TaskForm m={m} init={{ priority: "medium", status: "todo" }} onCancel={() => setEditing(null)} onSave={async (f) => { await api("/api/tasks", { method: "POST", json: f }); setEditing(null); await load(); refresh(); }} /></div>}

        {!shown.length ? <Empty>No tasks match these filters.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-zinc-200"><tr><th className="th">#</th><th className="th">Task</th><th className="th">Campaign</th><th className="th">Owner</th><th className="th">Due</th><th className="th">Priority</th><th className="th">Status</th><th className="th" /></tr></thead>
              <tbody>
                {shown.map((t) => editing === t.id ? (
                  <tr key={t.id}><td colSpan={8} className="py-2"><TaskForm m={m} init={t} onCancel={() => setEditing(null)} onSave={async (f) => {
                    const body = Object.fromEntries(["title", "description", "campaign_id", "owner_name", "due_date", "priority", "status"].map((k) => [k, f[k] ?? ""]));
                    await patch(t.id, body); setEditing(null);
                  }} /></td></tr>
                ) : (
                  <tr key={t.id} className="border-b border-zinc-100 align-top">
                    <td className="td text-xs text-zinc-400">{t.id}</td>
                    <td className="px-2 py-2 text-sm">
                      <div className="flex items-center gap-1.5 font-medium">
                        {t.source === "ai_copilot" && <span title="Created by AI copilot (user-confirmed)" className="inline-flex items-center gap-0.5 rounded bg-[#e8f1fd] px-1.5 text-[10px] font-medium text-[#1757ac]"><Bot className="h-3 w-3" />AI</span>}
                        {t.source === "insight" && <span title="Created from an insight card" className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 text-[10px] font-medium text-amber-800"><Lightbulb className="h-3 w-3" />Insight</span>}
                        {t.title}
                      </div>
                      {t.description && <div className="mt-0.5 max-w-xl whitespace-normal text-xs text-zinc-500">{t.description}</div>}
                      {t.linked_insight && <div className="mt-0.5 max-w-xl whitespace-normal text-xs text-zinc-400">Evidence: {t.linked_insight}</div>}
                    </td>
                    <td className="td text-xs">{t.campaign_name ?? "—"}</td>
                    <td className="td text-xs">{t.owner_name ?? "—"}</td>
                    <td className={`td text-xs tabular-nums ${t.status !== "done" && t.due_date && t.due_date < clock ? "font-semibold text-[#a8211f]" : ""}`}>{t.due_date ?? "—"}{t.status !== "done" && t.due_date && t.due_date < clock ? " · overdue" : ""}</td>
                    <td className="td"><span className={`rounded px-1.5 py-0.5 text-xs ${PRIO_CLS[t.priority]}`}>{t.priority}</span></td>
                    <td className="td">
                      <select className="input py-0.5 text-xs" value={t.status} onChange={(e) => patch(t.id, { status: e.target.value })} aria-label={`Status of task ${t.id}`}>
                        {STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td className="td">
                      <button title="Edit" className="rounded p-1 text-zinc-500 hover:bg-zinc-100" onClick={() => setEditing(t.id)}><Pencil className="h-3.5 w-3.5" /></button>
                      <button title="Delete" className="rounded p-1 text-zinc-500 hover:bg-zinc-100" onClick={() => del(t.id)}><Trash2 className="h-3.5 w-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {editing !== null && editing !== "new" && <button className="mt-2 flex items-center gap-1 text-xs text-zinc-500" onClick={() => setEditing(null)}><X className="h-3 w-3" />close editor</button>}
      </div>

      <div className="card">
        <div className="card-title">Activity log</div>
        <div className="card-sub mb-2">Every change to campaigns, data, targets, settings and tasks, including the ones confirmed through the AI copilot.</div>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-xs">
            <tbody>
              {log.map((l) => (
                <tr key={l.id} className="border-b border-zinc-100 align-top">
                  <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums text-zinc-400">{l.at}</td>
                  <td className="whitespace-nowrap py-1.5 pr-3">{l.actor}</td>
                  <td className="whitespace-nowrap py-1.5 pr-3 font-medium">{l.action} {l.entity} {l.entity_id && <span className="text-zinc-500">{l.entity_id}</span>}</td>
                  <td className="py-1.5 font-mono text-[10px] text-zinc-500">{(l.detail ?? "").slice(0, 220)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
