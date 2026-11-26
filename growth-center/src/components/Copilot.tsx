"use client";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Bot, Check, ChevronDown, ChevronRight, Database, Loader2, RotateCcw, Send, X } from "lucide-react";
import { api } from "@/lib/client";
import { useApp } from "./AppContext";

interface Proposal { id: string; kind: string; payload: any; rationale?: string; state?: "pending" | "confirmed" | "rejected" | "error"; note?: string }
interface Msg { role: "user" | "assistant"; content: string; trace?: any[]; proposals?: Proposal[]; model?: string | null; asOf?: string }

const SUGGESTIONS = [
  "How are we tracking against target, and what's the single biggest gap?",
  "Which campaigns are underperforming and where is the bottleneck?",
  "If we move ₹30,000 from Paid Social to Student Referrals, what happens?",
  "Create a task for the highest-priority fix.",
  "What share of attendees came from each college?",
];

function ProposalCard({ p, onResolve }: { p: Proposal; onResolve: (state: Proposal["state"], note?: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<any>(p.kind === "create_task" ? { ...p.payload } : null);
  const resolve = async (decision: "confirm" | "reject") => {
    setBusy(true);
    try {
      const r = await api(`/api/actions/${p.id}`, { method: "POST", json: { decision, edits: decision === "confirm" && edit ? edit : undefined } });
      onResolve(r.status === "confirmed" ? "confirmed" : "rejected", r.status === "confirmed" && p.kind === "create_task" ? `Task #${r.result?.id} created` : undefined);
    } catch (e: any) {
      onResolve("error", e.message);
    } finally {
      setBusy(false);
    }
  };
  const title = p.kind === "create_task" ? "Proposed task" : p.kind === "update_campaign" ? `Proposed change · ${p.payload.campaign_name}` : `Proposed task update · #${p.payload.task_id}`;
  return (
    <div className="mt-2 rounded-lg border border-[#257de0]/30 bg-[#f3f8fe] p-3 text-xs">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-semibold text-[#1757ac]">{title}</span>
        {p.state && p.state !== "pending" && (
          <span className={`rounded-full px-2 py-0.5 font-medium ${p.state === "confirmed" ? "bg-emerald-100 text-emerald-800" : p.state === "rejected" ? "bg-zinc-200 text-zinc-700" : "bg-red-100 text-red-800"}`}>
            {p.state === "confirmed" ? "✓ Applied" : p.state === "rejected" ? "Rejected" : "Error"}
          </span>
        )}
      </div>
      {p.kind === "create_task" && edit ? (
        <div className="space-y-1.5">
          <input disabled={p.state !== "pending"} className="w-full rounded border border-zinc-300 bg-white px-2 py-1" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} aria-label="Task title" />
          {edit.description && <p className="text-zinc-600">{edit.description}</p>}
          <div className="grid grid-cols-3 gap-1.5">
            <input disabled={p.state !== "pending"} className="rounded border border-zinc-300 bg-white px-2 py-1" value={edit.owner_name ?? ""} placeholder="Owner" onChange={(e) => setEdit({ ...edit, owner_name: e.target.value })} aria-label="Owner" />
            <input disabled={p.state !== "pending"} type="date" className="rounded border border-zinc-300 bg-white px-1 py-1" value={edit.due_date ?? ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} aria-label="Due date" />
            <select disabled={p.state !== "pending"} className="rounded border border-zinc-300 bg-white px-1 py-1" value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })} aria-label="Priority">
              <option>high</option><option>medium</option><option>low</option>
            </select>
          </div>
          {edit.campaign_id && <div className="text-zinc-500">Campaign: {edit.campaign_id}</div>}
        </div>
      ) : (
        <ul className="space-y-0.5">
          {Object.entries(p.payload.changes ?? {}).map(([k, v]) => (
            <li key={k}><span className="text-zinc-500">{k}:</span> <s className="text-zinc-400">{String(p.payload.before?.[k] ?? "—")}</s> → <b>{String(v)}</b></li>
          ))}
        </ul>
      )}
      {p.rationale && <p className="mt-1.5 text-zinc-600"><span className="font-medium">Why:</span> {p.rationale}</p>}
      {p.note && <p className="mt-1 text-zinc-700">{p.note}</p>}
      {(!p.state || p.state === "pending") && (
        <div className="mt-2 flex gap-2">
          <button disabled={busy} onClick={() => resolve("confirm")} className="flex items-center gap-1 rounded bg-[#257de0] px-2.5 py-1 font-medium text-white hover:bg-[#1b64be] disabled:opacity-50">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Confirm
          </button>
          <button disabled={busy} onClick={() => resolve("reject")} className="flex items-center gap-1 rounded bg-white px-2.5 py-1 ring-1 ring-zinc-300 hover:bg-zinc-50 disabled:opacity-50">
            <X className="h-3 w-3" /> Reject
          </button>
        </div>
      )}
    </div>
  );
}

function Trace({ trace }: { trace: any[] }) {
  const [open, setOpen] = useState(false);
  if (!trace?.length) return null;
  return (
    <div className="mt-2 text-[11px] text-zinc-500">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 hover:text-zinc-800">
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <Database className="h-3 w-3" /> Data used: {trace.length} lookup{trace.length > 1 ? "s" : ""}
      </button>
      {open && (
        <ul className="mt-1 space-y-1 rounded bg-zinc-50 p-2 font-mono">
          {trace.map((t, i) => (
            <li key={i} className={t.ok ? "" : "text-red-700"}>
              <b>{t.tool}</b>({Object.keys(t.args ?? {}).length ? JSON.stringify(t.args).slice(0, 220) : ""}) → {t.summary}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Copilot({ onClose }: { onClose: () => void }) {
  const { asOf, metrics, refresh } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { setMsgs(JSON.parse(localStorage.getItem("gc_chat") ?? "[]")); } catch {}
  }, []);
  useEffect(() => {
    localStorage.setItem("gc_chat", JSON.stringify(msgs.slice(-40)));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: text.trim(), asOf: asOf ?? metrics?.as_of }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const r = await api("/api/chat", { method: "POST", json: { messages: next.map(({ role, content }) => ({ role, content })), asOf: asOf ?? undefined } });
      setMsgs([...next, { role: "assistant", content: r.reply, trace: r.trace, proposals: (r.proposals ?? []).map((p: Proposal) => ({ ...p, state: "pending" })), model: r.model }]);
    } catch (e: any) {
      setMsgs([...next, { role: "assistant", content: `⚠️ ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const resolveProposal = (mi: number, pi: number, state: Proposal["state"], note?: string) => {
    setMsgs((m) => m.map((x, i) => (i !== mi ? x : { ...x, proposals: x.proposals!.map((p, j) => (j !== pi ? p : { ...p, state, note })) })));
    if (state === "confirmed") refresh();
    // Tell the copilot about the outcome so follow-ups have context.
    if (state === "confirmed" || state === "rejected")
      setMsgs((m) => [...m, { role: "user", content: `[System note: the user ${state} proposal ${msgs[mi].proposals![pi].id}${note ? ` — ${note}` : ""}.]` }, { role: "assistant", content: state === "confirmed" ? "Noted — the change is now live and the dashboards have refreshed." : "Okay, I won't apply that." }]);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-[#257de0]" aria-hidden />
          <div>
            <div className="text-sm font-semibold leading-tight">AI Growth Analyst & Copilot</div>
            <div className="text-[11px] text-zinc-500">
              Grounded in live app data · clock {asOf ?? metrics?.as_of ?? "…"} {metrics && !metrics.ai_configured && "· ⚠️ no API key"}
            </div>
          </div>
        </div>
        <div className="flex gap-1">
          <button title="Clear conversation" onClick={() => setMsgs([])} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100"><RotateCcw className="h-4 w-4" /></button>
          <button title="Close" onClick={onClose} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {!msgs.length && (
          <div className="space-y-3 text-sm text-zinc-600">
            <p>Ask about performance, diagnose problems, model budget moves, or turn an insight into a task. I use tools that query the current campaign data, so my answers change when the data changes. I&apos;ll tell you when the data can&apos;t answer.</p>
            <div className="space-y-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="block w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-left text-xs hover:border-[#257de0] hover:bg-[#f3f8fe]">{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) =>
          m.content.startsWith("[System note") ? null : (
            <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
              <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-900 px-3 py-2 text-sm text-white" : "w-full text-sm"}>
                {m.role === "user" ? m.content : (
                  <div className="prose-chat"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
                )}
                {m.proposals?.map((p, j) => <ProposalCard key={p.id} p={p} onResolve={(s, n) => resolveProposal(i, j, s, n)} />)}
                {m.trace && <Trace trace={m.trace} />}
              </div>
            </div>
          ),
        )}
        {busy && <div className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Analysing campaign data…</div>}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-zinc-200 p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input} onChange={(e) => setInput(e.target.value)} rows={2}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder="Ask a question or request an action…"
            className="min-h-[44px] flex-1 resize-none rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-[#257de0] focus:outline-none"
            aria-label="Message the copilot"
          />
          <button type="submit" disabled={busy || !input.trim()} className="rounded-md bg-[#257de0] p-2.5 text-white disabled:opacity-40" aria-label="Send"><Send className="h-4 w-4" /></button>
        </div>
      </form>
    </div>
  );
}
