/**
 * Copilot tools. Every number the copilot states must come from one of these calls, which read the
 * CURRENT database state through the same metrics engine the dashboard uses.
 * Write operations are never executed by the model — they create a pending proposal the user confirms in the UI.
 */
import { getDb, readOnlyQuery } from "../db";
import { loadSnapshot } from "../data";
import { addDays, computeMetrics, simulateReallocation, weekStart } from "../metrics";

const pct = (x: number | null | undefined) => (x == null ? null : Math.round(x * 1000) / 10);
const inr = (x: number | null | undefined) => (x == null ? null : Math.round(x));

function compactCampaign(c: any) {
  return {
    id: c.campaign_id, name: c.campaign_name, channel: c.channel, owner: c.owner_name, status: c.status,
    planned_budget_inr: c.budget_inr, spend_inr: c.spend, budget_used_pct: c.budget_used_pct,
    impressions: c.impressions, clicks: c.clicks, landing_sessions: c.sessions, anon_registration_starts: c.regStartsAnon,
    identified_people: c.identified, engaged_people: c.engaged, registration_start_people: c.regStartPeople,
    registered_people: c.registered, confirmed: c.confirmed, cancelled: c.cancelled, waitlisted: c.waitlisted, still_interested: c.interested,
    verified_attendees: c.attendees, opt_outs: c.optOuts, nurture_emails_sent_people: c.emailsSent,
    rates_pct: Object.fromEntries(Object.entries(c.rates).map(([k, v]) => [k, pct(v as number)])),
    costs_inr: Object.fromEntries(Object.entries(c.costs).map(([k, v]) => [k, inr(v as number)])),
    efficiency: { metric: c.efficiency.metric, value_inr: inr(c.efficiency.value), blended_inr: inr(c.efficiency.blended), ratio_vs_blended: c.efficiency.ratio },
    verdict: c.verdict, verdict_reasons: c.reasons,
    bottleneck: c.bottleneck ? { stage: c.bottleneck.stage, value_pct: pct(c.bottleneck.value), blended_pct: pct(c.bottleneck.blended) } : null,
    momentum_14d: c.momentum,
  };
}

export const TOOL_DECLARATIONS = [
  {
    name: "get_overview",
    description:
      "Headline KPIs vs the target plan in effect, budget, funnel totals, projection to event day, data exclusions and current assumptions. Call this first for any 'how are we doing' question.",
    parametersJsonSchema: {
      type: "object",
      properties: { as_of: { type: "string", description: "Snapshot date YYYY-MM-DD (end of day IST). Omit for the latest data date." } },
    },
  },
  {
    name: "get_campaign_performance",
    description:
      "Per-campaign funnel counts, conversion rates, costs, efficiency vs blended, rule-based verdict (SCALE/MAINTAIN/FIX/STOP/TOO_EARLY/PAUSED) with reasons, bottleneck stage and 14-day momentum. Use for comparisons, rankings, diagnosis.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        as_of: { type: "string", description: "YYYY-MM-DD; omit for latest." },
        campaign_ids: { type: "array", items: { type: "string" }, description: "Optional filter, e.g. ['C02']. Omit for all." },
      },
    },
  },
  {
    name: "get_trend",
    description:
      "Time series for one metric, daily or weekly, optionally for one campaign. Metrics: spend, impressions, clicks, landing_sessions, anon_registration_starts, identified, registrations, confirmations, cancellations, verified_visitors.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        metric: { type: "string", enum: ["spend", "impressions", "clicks", "landing_sessions", "anon_registration_starts", "identified", "registrations", "confirmations", "cancellations", "verified_visitors"] },
        granularity: { type: "string", enum: ["day", "week"] },
        campaign_id: { type: "string", description: "Optional campaign id like C03." },
        start: { type: "string", description: "YYYY-MM-DD inclusive (optional)" },
        end: { type: "string", description: "YYYY-MM-DD inclusive (optional)" },
      },
      required: ["metric"],
    },
  },
  {
    name: "simulate_budget_reallocation",
    description:
      "Model the effect on (expected) attendees of moving spend between campaigns, using a diminishing-returns curve calibrated on each campaign's observed efficiency. Output is a directional model, not evidence.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        moves: {
          type: "array",
          items: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, amount_inr: { type: "number" } }, required: ["from", "to", "amount_inr"] },
        },
        beta: { type: "number", description: "Diminishing-returns exponent 0-1 (default from settings, 0.7)." },
        as_of: { type: "string" },
      },
      required: ["moves"],
    },
  },
  {
    name: "list_tasks",
    description: "List execution tasks (title, campaign, owner, due date, status, priority, source). Overdue = due date before the given as_of date and not done.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["todo", "in_progress", "blocked", "done", "open"] },
        campaign_id: { type: "string" },
        owner_name: { type: "string" },
        as_of: { type: "string" },
      },
    },
  },
  {
    name: "query_data",
    description:
      "Run ONE read-only Postgres SELECT for questions the other tools cannot answer (e.g. counts by day of week, specific people, opt-outs in a date range). Use the schema in the system prompt. Prefer the clean views (v_external_people, v_registration_latest_status, v_verified_external_visitors, v_campaign_daily). Timestamps are text 'YYYY-MM-DD HH:MM:SS' IST. Max 200 rows returned.",
    parametersJsonSchema: {
      type: "object",
      properties: { sql: { type: "string" }, purpose: { type: "string", description: "One line: what this query answers." } },
      required: ["sql"],
    },
  },
  {
    name: "propose_task",
    description:
      "Propose a new trackable task in the management tool. Does NOT create it: the user must click Confirm in the chat. Use after a recommendation, when the user asks to act, or to turn an insight into execution.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string", description: "What to do, success metric and the data that motivated it." },
        campaign_id: { type: "string", description: "Campaign id or omit for cross-campaign." },
        owner_name: { type: "string", description: "Prefer the campaign owner." },
        due_date: { type: "string", description: "YYYY-MM-DD" },
        priority: { type: "string", enum: ["high", "medium", "low"] },
        linked_insight: { type: "string", description: "The evidence (numbers) behind this task." },
      },
      required: ["title", "priority"],
    },
  },
  {
    name: "propose_campaign_change",
    description:
      "Propose changing a campaign's status (active/paused/stopped/planned), planned budget, or owner. Does NOT apply it: the user must confirm in the chat.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        status: { type: "string", enum: ["active", "paused", "stopped", "planned"] },
        budget_inr: { type: "number" },
        owner_name: { type: "string" },
        reason: { type: "string" },
      },
      required: ["campaign_id", "reason"],
    },
  },
  {
    name: "propose_task_update",
    description: "Propose updating an existing task's status, owner, due date or priority. Requires user confirmation.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        task_id: { type: "number" },
        status: { type: "string", enum: ["todo", "in_progress", "blocked", "done"] },
        owner_name: { type: "string" },
        due_date: { type: "string" },
        priority: { type: "string", enum: ["high", "medium", "low"] },
        reason: { type: "string" },
      },
      required: ["task_id"],
    },
  },
];

export interface ToolContext {
  asOf?: string;
  proposals: { id: string; kind: string; payload: any; rationale?: string }[];
}

async function createProposal(ctx: ToolContext, kind: string, payload: any, rationale?: string) {
  const db = await getDb();
  const id = `pa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  await db.query(`insert into pending_actions (id, kind, payload, rationale) values ($1,$2,$3,$4)`, [id, kind, JSON.stringify(payload), rationale ?? null]);
  ctx.proposals.push({ id, kind, payload, rationale });
  return { proposal_id: id, status: "awaiting_user_confirmation", note: "Shown to the user with Confirm / Reject buttons. Tell the user it needs their confirmation; do not claim it is done." };
}

export async function runTool(name: string, args: any, ctx: ToolContext): Promise<any> {
  const snap = await loadSnapshot();
  const asOf = args?.as_of || ctx.asOf;
  const ids = new Set(snap.campaigns.map((c) => c.campaign_id));
  const checkCampaign = (cid?: string) => {
    if (cid && !ids.has(cid)) throw new Error(`Unknown campaign_id '${cid}'. Valid ids: ${[...ids].join(", ")}`);
  };

  switch (name) {
    case "get_overview": {
      const m = computeMetrics(snap, asOf);
      return {
        as_of: m.as_of, phase: m.phase, event: m.event, target_version: m.target_version, target_effective_at: m.target_effective_at,
        vs_target: Object.fromEntries(Object.entries(m.vsTarget).map(([k, v]) => [k, { ...v, attainment_pct: v.goal ? pct(v.actual / v.goal) : null }])),
        all_target_versions: m.targets_history,
        totals: m.totals,
        blended: { rates_pct: Object.fromEntries(Object.entries(m.blended.rates).map(([k, v]) => [k, pct(v as number)])), costs_inr: Object.fromEntries(Object.entries(m.blended.costs).map(([k, v]) => [k, inr(v as number)])), efficiency_metric: m.blended.efficiency_metric, efficiency_inr: inr(m.blended.efficiency_value) },
        funnel: m.funnel,
        projection: m.projection,
        verdict_summary: m.campaigns.map((c) => ({ id: c.campaign_id, name: c.campaign_name, verdict: c.verdict })),
        exclusions: m.exclusions,
        assumptions: m.assumptions,
        decision_rules: m.rules,
      };
    }
    case "get_campaign_performance": {
      const m = computeMetrics(snap, asOf);
      (args?.campaign_ids ?? []).forEach(checkCampaign);
      const list = m.campaigns.filter((c) => !args?.campaign_ids?.length || args.campaign_ids.includes(c.campaign_id));
      return { as_of: m.as_of, phase: m.phase, efficiency_metric: m.blended.efficiency_metric, blended_efficiency_inr: inr(m.blended.efficiency_value), walk_in_visitors_unattributed: m.totals.walk_in_visitors, campaigns: list.map(compactCampaign) };
    }
    case "get_trend": {
      checkCampaign(args.campaign_id);
      const gran = args.granularity === "day" ? "day" : "week";
      const end = args.end || asOf || snap.event.history_end;
      const start = args.start || snap.event.history_start;
      const key = (d: string) => (gran === "day" ? d.slice(0, 10) : weekStart(d));
      const out = new Map<string, number>();
      const add = (d: string, v = 1) => {
        const day = d.slice(0, 10);
        if (day < start || day > end) return;
        out.set(key(d), (out.get(key(d)) ?? 0) + v);
      };
      const ext = new Set(snap.people.filter((p) => p.person_type === "external").map((p) => p.person_id));
      const cid = args.campaign_id;
      const dailyField: Record<string, string> = { spend: "marketing_spend_inr", impressions: "impressions", clicks: "clicks", landing_sessions: "landing_page_sessions", anon_registration_starts: "registration_starts" };
      const metric = args.metric as string;
      if (dailyField[metric]) {
        for (const d of snap.daily) if (!cid || d.campaign_id === cid) add(d.activity_date, d[dailyField[metric]]);
      } else if (metric === "identified") {
        for (const p of snap.people) if (p.person_type === "external" && p.first_seen_at && (!cid || p.first_campaign_id === cid)) add(p.first_seen_at);
      } else if (metric === "registrations") {
        for (const r of snap.registrations) if (ext.has(r.person_id) && (!cid || r.campaign_id === cid)) add(r.registered_at);
      } else if (metric === "confirmations" || metric === "cancellations") {
        const st = metric === "confirmations" ? "confirmed" : "cancelled";
        for (const h of snap.history) if (h.status === st && ext.has(h.person_id) && (!cid || h.campaign_id === cid)) add(h.effective_at);
      } else if (metric === "verified_visitors") {
        const firstSeen = new Map<string, any>();
        for (const k of snap.checkins) {
          if (k.result !== "admitted" || k.verification !== "verified" || !ext.has(k.person_id)) continue;
          if (cid && k.campaign_id !== cid) continue;
          const prev = firstSeen.get(k.person_id);
          if (!prev || k.occurred_at < prev) firstSeen.set(k.person_id, k.occurred_at);
        }
        for (const ts of firstSeen.values()) add(ts);
      } else throw new Error(`Unknown metric ${metric}`);
      const series = [...out.entries()].sort().map(([period, value]) => ({ period, value }));
      return {
        metric, granularity: gran, campaign_id: cid ?? "all", start, end, series, total: series.reduce((s, x) => s + x.value, 0),
        notes: [
          ["impressions", "clicks", "landing_sessions", "anon_registration_starts"].includes(metric) ? "Anonymous event counts — not unique people." : null,
          metric === "confirmations" || metric === "cancellations" ? "Counts status-change events (a registration can be confirmed, cancelled and reconfirmed)." : null,
          gran === "week" ? "Weeks start Monday." : null,
        ].filter(Boolean),
      };
    }
    case "simulate_budget_reallocation": {
      const m = computeMetrics(snap, asOf);
      const moves = (args.moves ?? []).map((x: any) => ({ from: x.from, to: x.to, amount: Number(x.amount_inr) }));
      moves.forEach((x: any) => { checkCampaign(x.from); checkCampaign(x.to); });
      return simulateReallocation(m, moves, args.beta ?? parseFloat(snap.settings.diminishing_returns_beta ?? "0.7"));
    }
    case "list_tasks": {
      const db = await getDb();
      const clock = asOf || snap.event.history_end;
      const rows = await db.query(`select t.*, c.campaign_name from tasks t left join campaigns c using (campaign_id) order by t.due_date nulls last, t.id`);
      const f = rows.filter((t) =>
        (!args.status || (args.status === "open" ? t.status !== "done" : t.status === args.status)) &&
        (!args.campaign_id || t.campaign_id === args.campaign_id) &&
        (!args.owner_name || String(t.owner_name ?? "").toLowerCase().includes(String(args.owner_name).toLowerCase())),
      ).map((t) => ({ ...t, overdue: t.status !== "done" && !!t.due_date && t.due_date < clock }));
      return { clock_date: clock, count: f.length, tasks: f };
    }
    case "query_data": {
      const res = await readOnlyQuery(String(args.sql));
      return { purpose: args.purpose, row_count: res.rows.length, truncated: res.truncated, rows: res.rows };
    }
    case "propose_task": {
      checkCampaign(args.campaign_id);
      const clock = asOf || snap.event.history_end;
      const payload = {
        title: args.title, description: args.description ?? null, campaign_id: args.campaign_id ?? null,
        owner_name: args.owner_name ?? snap.campaigns.find((c) => c.campaign_id === args.campaign_id)?.owner_name ?? null,
        due_date: args.due_date ?? addDays(clock, 3), priority: args.priority ?? "medium", linked_insight: args.linked_insight ?? null,
      };
      return createProposal(ctx, "create_task", payload, args.linked_insight);
    }
    case "propose_campaign_change": {
      checkCampaign(args.campaign_id);
      const c = snap.campaigns.find((x) => x.campaign_id === args.campaign_id)!;
      const changes: any = {};
      if (args.status && args.status !== c.status) changes.status = args.status;
      if (args.budget_inr != null && Math.round(args.budget_inr) !== Number(c.budget_inr)) changes.budget_inr = Math.round(args.budget_inr);
      if (args.owner_name && args.owner_name !== c.owner_name) changes.owner_name = args.owner_name;
      if (!Object.keys(changes).length) throw new Error("Nothing would change: the requested values equal the current ones (status, budget_inr, owner_name).");
      const before = Object.fromEntries(Object.keys(changes).map((k) => [k, c[k]]));
      return createProposal(ctx, "update_campaign", { campaign_id: c.campaign_id, campaign_name: c.campaign_name, changes, before }, args.reason);
    }
    case "propose_task_update": {
      const db = await getDb();
      const t = (await db.query(`select * from tasks where id=$1`, [args.task_id]))[0];
      if (!t) throw new Error(`Task ${args.task_id} not found.`);
      const changes: any = {};
      for (const k of ["status", "owner_name", "due_date", "priority"]) if (args[k] && args[k] !== t[k]) changes[k] = args[k];
      if (!Object.keys(changes).length) throw new Error("No change specified.");
      return createProposal(ctx, "update_task", { task_id: t.id, title: t.title, changes, before: Object.fromEntries(Object.keys(changes).map((k) => [k, t[k]])) }, args.reason);
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

export const DB_SCHEMA_FOR_PROMPT = `
Tables (all timestamps text 'YYYY-MM-DD HH:MM:SS' in IST; dates 'YYYY-MM-DD'):
- campaigns(campaign_id, campaign_name, channel, target_audience, objective, owner_name, planned_start_at, planned_end_at, status, budget_inr [planned allocation, simulated], notes)
- daily_marketing(activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform, origin['dataset'|'manual'])  -- anonymous counts, NOT people
- people(person_id, person_name, person_type['external'|'internal'|'staff'|'test'], first_seen_at, first_touch_source['campaign'|'walk_in'|'internal_registration'|'event_access'], first_campaign_id)
- interactions(interaction_id, person_id, campaign_id, occurred_at, event_type['page_visit'|'brochure_download'|'registration_start'|'event_question_submitted'|'nurture_email_sent'|'nurture_email_opened'|'nurture_email_clicked'|'opted_out'], detail)
- registrations(registration_id, person_id, campaign_id, registered_at)
- registration_history(history_id, registration_id, person_id, campaign_id, effective_at, status['interested'|'confirmed'|'cancelled'|'waitlisted'])  -- full-state versions; latest per registration wins
- checkins(event_id, person_id, registration_id, campaign_id, occurred_at, result['admitted'|'denied'|'pending'], verification['verified'|'unverified'], source['scanner'|'manual'])
- targets(target_version, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr)
- tasks(id, title, description, campaign_id, owner_name, due_date, status, priority, source, linked_insight, created_at, updated_at)
- team(owner_id, owner_name); activity_log(id, at, actor, action, entity, entity_id, detail)
Clean views (already apply the counting rules):
- v_external_people (external people + first_campaign_name)
- v_registration_latest_status(registration_id, person_id, campaign_id, campaign_name, status, status_since, registered_at, person_type)  -- final status, all dates; filter person_type='external'
- v_verified_external_visitors(person_id, first_admitted_at, days_attended, registration_id, campaign_id, campaign_name, seen_by_scanner, seen_manually)  -- campaign_id NULL = walk-in
- v_campaign_daily (daily_marketing + campaign_name, channel, owner_name)
`;
