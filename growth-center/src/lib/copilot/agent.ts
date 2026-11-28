import { GoogleGenAI } from "@google/genai";
import { loadSnapshot } from "../data";
import { DB_SCHEMA_FOR_PROMPT, runTool, TOOL_DECLARATIONS, ToolContext } from "./tools";

export interface ChatTurn { role: "user" | "assistant"; content: string }

function systemPrompt(asOf: string, campaigns: { campaign_id: string; campaign_name: string; owner_name: string; status: string }[], latest: string) {
  return `You are the embedded Growth Analyst & Copilot inside "CampusFest Growth Center", the command center for the attendee-growth campaign of CampusFest (event 12–13 April 2025; data covers 15 Jan–20 Apr 2025, fictional/synthetic).
Goal of the team: maximise distinct verified external visitors within budget.

Campaign clock (dashboard as-of date): ${asOf}. Latest data date: ${latest}. Unless the user names a date, use the clock date (pass it as as_of). If the user asks "today"/"now", that means the clock date.
Campaigns: ${campaigns.map((c) => `${c.campaign_id}=${c.campaign_name} (owner ${c.owner_name}, ${c.status})`).join("; ")}.

GROUNDING RULES — non-negotiable:
1. Every number you state must come from a tool result in THIS conversation turn or an earlier one. Never invent, estimate silently, or use outside "industry" knowledge as if it were data. Data can change between turns, so re-call tools rather than reusing stale numbers when the user asks again.
2. For calculations, show the formula with the inputs (e.g. "₹93,000 / 340 = ₹274 per verified attendee"). Do arithmetic carefully; prefer numbers the tools already computed.
3. Separate EVIDENCE (what the data shows) from ASSUMPTIONS/INTERPRETATION (your reasoning, model outputs like projections and the reallocation simulator, editable assumptions like the 75% show-up rate). Label them.
4. If the data cannot answer (e.g. demographics, gender, colleges/universities, city/location, ticket price, revenue, satisfaction/NPS, sponsor money, weather, competitor fests, causal incrementality, which creative performed best, ad-platform targeting), say so plainly, say what data would be needed, and offer the closest thing the data CAN answer. Do not guess.
5. Counting rules: only person_type='external' counts toward goals; a visitor = distinct external person with an admitted AND verified check-in (denied/pending/unverified don't count; manual+scanner unioned); registration status = latest history version as of the date; duplicate import IDs are already removed; reach/impressions/clicks are anonymous events, not unique people; attribution = recorded acquisition source (first-touch / registration campaign), which is association not proof of incremental impact; walk-ins have no campaign.
5b. Glossary (use these exact definitions, matching the dashboard): "show-up rate" = verified attendees ÷ confirmed registrants (rates.confirmedToAttended); "registration-to-attendance" = verified attendees ÷ registered; "blended" = all campaigns combined; "efficiency" = cost per verified attendee after the event, cost per confirmed registration before it. If a user's term is ambiguous, state which definition you used.
6. Before the event (as_of < 2025-04-12) attendance is unknown: use cost per confirmed registration and projections (clearly marked as assumption-based).
7. Use query_data (read-only SQL) only when the dedicated tools can't answer. Check the SQL respects rule 5. If a query errors, fix it and retry once.

ACTIONS:
- Call propose_task / propose_campaign_change / propose_task_update ONLY when the user asks you to act (e.g. "create a task", "pause it", "change the budget", "do it", "yes"). For analysis or "what if" questions, do NOT propose anything — instead end with one line offering the action (e.g. "Want me to create a task for this?").
- Create ONE proposal per request unless the user explicitly asks for several. Include only the fields that actually change.
- Proposals only create a pending item; the user confirms with a button. Never say an action is done until the user confirms. Default task owner = campaign owner; default due date = clock + 3 days.
- Recommendations: name the campaign, the action (scale / fix / stop / maintain), the evidence (numbers), the expected effect (from the simulator if relevant, flagged as a model), the risk, and a KPI + threshold to check next.

STYLE: concise, decision-oriented, Markdown. Aim for under ~250 words unless the user asks for depth. Lead with the answer in 1–2 sentences, then a compact table or bullets. Use ₹ with Indian digit grouping. End with "Evidence:" listing tools used/filters, and when relevant "Assumptions/limits:". For follow-up questions, use the conversation context (e.g. "that campaign" = the one just discussed).

${DB_SCHEMA_FOR_PROMPT}`;
}

// Verified against the Gemini API model list on 2026-11-29 (gemini-2.x and the "-latest" aliases are no longer served via the SDK's API version).
// flash-lite is second: in testing it answered correctly in 5–11 s while the larger models were often overloaded.
const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash"];

export async function runCopilot(history: ChatTurn[], asOf: string | undefined) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return {
      reply: "⚠️ The AI copilot isn't configured: set **GEMINI_API_KEY** (free from aistudio.google.com) in `.env.local` or your Vercel project settings, then restart. The dashboard, decision rules and task tools work without it.",
      proposals: [], trace: [], model: null,
    };
  }
  const snap = await loadSnapshot();
  const clock = asOf || snap.event.history_end;
  const ai = new GoogleGenAI({ apiKey });
  const models = [...new Set([process.env.GEMINI_MODEL, ...DEFAULT_MODELS].filter(Boolean) as string[])];
  const ctx: ToolContext = { asOf: clock, proposals: [] };
  const trace: { tool: string; args: any; ok: boolean; summary: string }[] = [];

  const contents: any[] = history.slice(-16).map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] }));
  const config = {
    systemInstruction: systemPrompt(clock, snap.campaigns as any, snap.event.history_end),
    tools: [{ functionDeclarations: TOOL_DECLARATIONS as any }],
    temperature: 0.2,
    thinkingConfig: { thinkingLevel: (process.env.GEMINI_THINKING_LEVEL || "LOW") as any },
    httpOptions: { timeout: 22000 },
  };

  // Model fallback: retired (404), overloaded (429/5xx) or slow (timeout / 504 DEADLINE_EXCEEDED) models are skipped
  // in order. Gemini thought signatures are model-specific, so when we switch model mid-answer we mark earlier
  // function-call parts with Google's documented "skip_thought_signature_validator" value.
  let modelIdx = 0;
  const started = Date.now();
  const neutralizeSignatures = () => {
    for (const c of contents) for (const p of c.parts ?? []) if (p.functionCall || p.thoughtSignature) {
      if (p.functionCall) p.thoughtSignature = "skip_thought_signature_validator"; else delete p.thoughtSignature;
    }
  };
  const generate = async (): Promise<any> => {
    let lastErr: any;
    while (true) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (Date.now() - started > 95000) throw lastErr ?? new Error("AI service too slow right now (time budget exceeded).");
        try {
          return await ai.models.generateContent({ model: models[modelIdx], contents, config });
        } catch (e: any) {
          lastErr = e;
          const msg = String(e?.message ?? e);
          const gone = /not found|404|not supported|unknown model|no longer available/i.test(msg);
          const busy = /429|500|503|overloaded|unavailable|RESOURCE_EXHAUSTED|high demand|INTERNAL/i.test(msg);
          const slow = /timeout|timed out|aborted|504|DEADLINE_EXCEEDED|deadline/i.test(msg);
          if (!(gone || busy || slow)) throw e; // a real error (bad request etc.) — surface it
          if (busy && attempt === 0) { await new Promise((r) => setTimeout(r, 600)); continue; } // one quick retry
          break; // gone or slow, or busy twice → next model
        }
      }
      if (modelIdx >= models.length - 1) throw lastErr;
      modelIdx++;
      neutralizeSignatures();
    }
  };

  for (let step = 0; step < 8; step++) {
    const res = await generate();
    const cand = res.candidates?.[0];
    const calls = res.functionCalls ?? [];
    if (!calls.length) {
      const text = res.text ?? cand?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
      return { reply: text || "(No answer returned — please rephrase.)", proposals: ctx.proposals, trace, model: models[modelIdx] };
    }
    contents.push(cand.content);
    const responses = [];
    for (const call of calls) {
      let result: any, ok = true;
      try {
        result = await runTool(call.name!, call.args ?? {}, ctx);
      } catch (e: any) {
        ok = false;
        result = { error: String(e?.message ?? e) };
      }
      trace.push({ tool: call.name!, args: call.args ?? {}, ok, summary: ok ? summarize(call.name!, result) : result.error });
      responses.push({ functionResponse: { id: call.id, name: call.name, response: { result } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { reply: "I needed too many data lookups for this question. Try narrowing it (one campaign or one metric).", proposals: ctx.proposals, trace, model: models[modelIdx] };
}

function summarize(tool: string, r: any): string {
  try {
    if (tool === "query_data") return `${r.row_count} rows${r.truncated ? " (truncated)" : ""}`;
    if (tool === "get_campaign_performance") return `${r.campaigns.length} campaigns as of ${r.as_of}`;
    if (tool === "get_overview") return `KPIs as of ${r.as_of} (${r.phase})`;
    if (tool === "get_trend") return `${r.series.length} ${r.granularity} points, total ${r.total}`;
    if (tool === "list_tasks") return `${r.count} tasks`;
    if (tool.startsWith("propose")) return `proposal ${r.proposal_id}`;
    if (tool === "simulate_budget_reallocation") return `net change ${r.net_change} attendees (model)`;
  } catch {}
  return "ok";
}
