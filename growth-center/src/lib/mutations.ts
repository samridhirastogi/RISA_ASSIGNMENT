import { httpError, isDate, mutate } from "./api";
import { getDb } from "./db";

const CAMPAIGN_FIELDS = ["campaign_name", "channel", "target_audience", "objective", "owner_name", "planned_start_at", "planned_end_at", "status", "budget_inr", "notes"];
const TASK_FIELDS = ["title", "description", "campaign_id", "owner_name", "due_date", "status", "priority", "linked_insight"];
const DAILY_NUM = ["impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr"];
export const STATUSES = {
  campaign: ["active", "paused", "stopped", "planned"],
  task: ["todo", "in_progress", "blocked", "done"],
  priority: ["high", "medium", "low"],
};

export async function createCampaign(b: any, actor: string) {
  if (!b.campaign_name?.trim()) throw httpError("campaign_name is required");
  if (b.status && !STATUSES.campaign.includes(b.status)) throw httpError(`Invalid status ${b.status}`);
  const db = await getDb();
  const ids = (await db.query<{ campaign_id: string }>(`select campaign_id from campaigns`)).map((r) => r.campaign_id);
  let n = ids.length + 1, id = `C${String(n).padStart(2, "0")}`;
  while (ids.includes(id)) id = `C${String(++n).padStart(2, "0")}`;
  return mutate(actor, "create", "campaign", id, b, async (tx) =>
    (await tx.query(
      `insert into campaigns (campaign_id, campaign_name, channel, target_audience, objective, owner_name, planned_start_at, planned_end_at, status, budget_inr, notes, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS')) returning *`,
      [id, b.campaign_name.trim(), b.channel || "other", b.target_audience ?? null, b.objective ?? null, b.owner_name ?? null,
        b.planned_start_at || null, b.planned_end_at || null, b.status ?? "planned", Math.round(+b.budget_inr || 0), b.notes ?? null],
    ))[0]);
}

export async function updateCampaign(id: string, b: any, actor: string) {
  const db = await getDb();
  const before = (await db.query(`select * from campaigns where campaign_id=$1`, [id]))[0];
  if (!before) throw httpError(`Campaign ${id} not found`, 404);
  const sets: string[] = [], vals: unknown[] = [];
  for (const f of CAMPAIGN_FIELDS) if (f in b) {
    if (f === "status" && !STATUSES.campaign.includes(b[f])) throw httpError(`Invalid status ${b[f]}`);
    if (f === "budget_inr" && (isNaN(+b[f]) || +b[f] < 0)) throw httpError("budget_inr must be a non-negative number");
    vals.push(f === "budget_inr" ? Math.round(+b[f]) : b[f]);
    sets.push(`${f}=$${vals.length}`);
  }
  if (!sets.length) throw httpError("Nothing to update");
  vals.push(id);
  const changes = Object.fromEntries(CAMPAIGN_FIELDS.filter((f) => f in b).map((f) => [f, { from: before[f], to: b[f] }]));
  return mutate(actor, "update", "campaign", id, changes, async (tx) =>
    (await tx.query(`update campaigns set ${sets.join(",")} where campaign_id=$${vals.length} returning *`, vals))[0]);
}

export async function createTask(b: any, actor: string, source = "manual") {
  if (!b.title?.trim()) throw httpError("title is required");
  if (b.status && !STATUSES.task.includes(b.status)) throw httpError("invalid status");
  if (b.priority && !STATUSES.priority.includes(b.priority)) throw httpError("invalid priority");
  if (b.due_date && !isDate(b.due_date)) throw httpError("due_date must be YYYY-MM-DD");
  return mutate(actor, "create", "task", b.title, b, async (tx) =>
    (await tx.query(
      `insert into tasks (title, description, campaign_id, owner_name, due_date, status, priority, source, linked_insight)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [b.title.trim(), b.description ?? null, b.campaign_id || null, b.owner_name ?? null, b.due_date || null,
        b.status ?? "todo", b.priority ?? "medium", source, b.linked_insight ?? null],
    ))[0], false);
}

export async function updateTask(id: number, b: any, actor: string) {
  const db = await getDb();
  const before = (await db.query(`select * from tasks where id=$1`, [id]))[0];
  if (!before) throw httpError(`Task ${id} not found`, 404);
  const sets: string[] = [], vals: unknown[] = [];
  for (const f of TASK_FIELDS) if (f in b) {
    if (f === "status" && !STATUSES.task.includes(b[f])) throw httpError("invalid status");
    if (f === "priority" && !STATUSES.priority.includes(b[f])) throw httpError("invalid priority");
    if (f === "due_date" && b[f] && !isDate(b[f])) throw httpError("due_date must be YYYY-MM-DD");
    vals.push(b[f] === "" ? null : b[f]);
    sets.push(`${f}=$${vals.length}`);
  }
  if (!sets.length) throw httpError("Nothing to update");
  sets.push(`updated_at=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS')`);
  vals.push(id);
  const changes = Object.fromEntries(TASK_FIELDS.filter((f) => f in b).map((f) => [f, { from: before[f], to: b[f] }]));
  return mutate(actor, "update", "task", id, changes, async (tx) =>
    (await tx.query(`update tasks set ${sets.join(",")} where id=$${vals.length} returning *`, vals))[0], false);
}

export async function deleteTask(id: number, actor: string) {
  const db = await getDb();
  const before = (await db.query(`select * from tasks where id=$1`, [id]))[0];
  if (!before) throw httpError(`Task ${id} not found`, 404);
  await mutate(actor, "delete", "task", id, { title: before.title }, (tx) => tx.query(`delete from tasks where id=$1`, [id]), false);
  return { deleted: id };
}

function cleanDaily(b: any, partial = false) {
  const out: Record<string, unknown> = {};
  if (!partial || "campaign_id" in b) { if (!b.campaign_id) throw httpError("campaign_id is required"); out.campaign_id = b.campaign_id; }
  if (!partial || "activity_date" in b) { if (!isDate(b.activity_date)) throw httpError("activity_date must be YYYY-MM-DD"); out.activity_date = b.activity_date; }
  for (const f of DAILY_NUM) if (!partial || f in b) {
    const v = b[f] === "" || b[f] == null ? 0 : Number(b[f]);
    if (!Number.isFinite(v)) throw httpError(`${f} must be a number`);
    if (f !== "marketing_spend_inr" && v < 0) throw httpError(`${f} cannot be negative`);
    out[f] = Math.round(v);
  }
  return out;
}

export async function createDaily(b: any, actor: string) {
  const row = cleanDaily(b);
  const db = await getDb();
  if (!(await db.query(`select 1 from campaigns where campaign_id=$1`, [row.campaign_id])).length) throw httpError("Unknown campaign_id");
  const id = `AD-${row.campaign_id}-M${Date.now().toString(36)}`;
  return mutate(actor, "create", "daily_marketing", id, row, async (tx) =>
    (await tx.query(
      `insert into daily_marketing (activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform, origin)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual entry','manual') returning *`,
      [id, row.campaign_id, row.activity_date, row.impressions, row.clicks, row.reported_reach, row.landing_page_sessions, row.registration_starts, row.marketing_spend_inr],
    ))[0]);
}

export async function updateDaily(id: string, b: any, actor: string) {
  const db = await getDb();
  const before = (await db.query(`select * from daily_marketing where activity_id=$1`, [id]))[0];
  if (!before) throw httpError(`Row ${id} not found`, 404);
  const row = cleanDaily(b, true);
  const keys = Object.keys(row);
  if (!keys.length) throw httpError("Nothing to update");
  const vals = keys.map((k) => row[k]);
  vals.push(id);
  const changes = Object.fromEntries(keys.map((k) => [k, { from: before[k], to: row[k] }]));
  return mutate(actor, "update", "daily_marketing", id, changes, async (tx) =>
    (await tx.query(`update daily_marketing set ${keys.map((k, i) => `${k}=$${i + 1}`).join(",")} where activity_id=$${vals.length} returning *`, vals))[0]);
}

export async function deleteDaily(id: string, actor: string) {
  const db = await getDb();
  const before = (await db.query(`select * from daily_marketing where activity_id=$1`, [id]))[0];
  if (!before) throw httpError(`Row ${id} not found`, 404);
  await mutate(actor, "delete", "daily_marketing", id, before, (tx) => tx.query(`delete from daily_marketing where activity_id=$1`, [id]));
  return { deleted: id };
}
