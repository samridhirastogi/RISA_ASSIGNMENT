/**
 * Database access layer.
 *  - DATABASE_URL set  -> Postgres (Supabase) via postgres.js
 *  - otherwise         -> embedded PGlite (real Postgres compiled to WASM) persisted to ./.data/pglite
 * Both speak the same SQL, so schema, seed and queries are identical locally and in production.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA_SQL, VIEWS_SQL } from "./schema";

export type Row = Record<string, any>;
export interface Tx {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface DB extends Tx {
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  kind: "postgres" | "pglite";
}

async function makePostgres(url: string): Promise<DB> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  const q = async <T,>(s: any, text: string, params: unknown[] = []) =>
    (await s.unsafe(text, params as any[])) as unknown as T[];
  return {
    kind: "postgres",
    query: (text, params) => q(sql, text, params),
    exec: async (text) => {
      await sql.unsafe(text);
    },
    transaction: (fn) =>
      sql.begin(async (tx: any) => fn({ query: (text, params) => q(tx, text, params) })) as any,
  };
}

async function makePglite(): Promise<DB> {
  const { PGlite } = await import("@electric-sql/pglite");
  // Default lives outside the repo (synced folders such as OneDrive/Dropbox lock database files).
  const dir =
    process.env.PGLITE_DIR ||
    (process.env.VERCEL ? "/tmp/pglite" : path.join(os.homedir(), ".campusfest-growth-center", "pglite"));
  fs.mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    kind: "pglite",
    query: async (text, params) => (await pg.query(text, params as any[])).rows as any,
    exec: async (text) => {
      await pg.exec(text);
    },
    transaction: (fn) =>
      pg.transaction(async (tx) => fn({ query: async (text, params) => (await tx.query(text, params as any[])).rows as any })),
  };
}

const g = globalThis as unknown as { __gcdb?: Promise<DB> };

export function getDb(): Promise<DB> {
  if (!g.__gcdb) {
    g.__gcdb = (async () => {
      const db = process.env.DATABASE_URL ? await makePostgres(process.env.DATABASE_URL) : await makePglite();
      await ensureSchema(db);
      return db;
    })().catch((e) => {
      g.__gcdb = undefined;
      throw e;
    });
  }
  return g.__gcdb;
}

async function ensureSchema(db: DB) {
  const r = await db.query<{ t: string | null }>("select to_regclass('public.meta')::text as t");
  if (!r[0]?.t) {
    await db.exec(SCHEMA_SQL);
    await db.exec(VIEWS_SQL);
    await seedAll(db);
  }
}

/* ------------------------------------------------------------------ seed */

function readSeed(name: string): Row[] {
  const p = path.join(process.cwd(), "data", "seed", `${name}.json`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

async function bulkInsert(tx: Tx, table: string, cols: string[], rows: Row[], conflictKey: string) {
  let inserted = 0;
  const chunk = Math.max(1, Math.floor(20000 / cols.length));
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part
      .map((r) => {
        const ph = cols.map((c) => {
          params.push(r[c] ?? null);
          return `$${params.length}`;
        });
        return `(${ph.join(",")})`;
      })
      .join(",");
    const res = await tx.query<{ n: number }>(
      `with ins as (insert into ${table} (${cols.join(",")}) values ${values} on conflict (${conflictKey}) do nothing returning 1) select count(*)::int as n from ins`,
      params,
    );
    inserted += Number(res[0]?.n ?? 0);
  }
  return inserted;
}

/** Simulated (clearly labelled) planned budget allocation per campaign — not in the source data. */
const PLANNED_BUDGET: Record<string, number> = {
  C01: 45000, C02: 95000, C03: 60000, C04: 35000, C05: 22000, C06: 15000, C07: 18000,
};

export async function seedAll(db: DB) {
  const quality: Row[] = [];
  await db.transaction(async (tx) => {
    const ev = readSeed("event")[0];
    await tx.query(
      `insert into event (event_name, history_start, history_end, event_starts_at, event_ends_at, timezone, currency) values ($1,$2,$3,$4,$5,$6,$7)`,
      [ev.event_name, ev.history_start, ev.history_end, ev.event_starts_at, ev.event_ends_at, ev.timezone, ev.currency],
    );
    const targets = readSeed("targets");
    await bulkInsert(tx, "targets",
      ["target_version", "effective_at", "identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"],
      targets, "target_version");

    const camps = readSeed("campaigns");
    const team = new Map<string, string>();
    for (const c of camps) team.set(c.owner_id, c.owner_name);
    await bulkInsert(tx, "campaigns",
      ["campaign_id", "campaign_name", "channel", "target_audience", "objective", "owner_id", "owner_name", "created_at", "planned_start_at", "planned_end_at", "budget_inr"],
      camps.map((c) => ({ ...c, budget_inr: PLANNED_BUDGET[c.campaign_id] ?? 0 })), "campaign_id");

    const add = async (name: string, table: string, cols: string[], key: string, map?: (r: Row) => Row) => {
      const raw = readSeed(name);
      for (const r of raw) if (r.owner_id && r.owner_name) team.set(r.owner_id, r.owner_name);
      const rows = map ? raw.map(map) : raw;
      const n = await bulkInsert(tx, table, cols, rows, key);
      quality.push({ table_name: table, raw_rows: raw.length, loaded_rows: n, duplicates_removed: raw.length - n });
    };
    await add("daily_marketing", "daily_marketing",
      ["activity_id", "campaign_id", "activity_date", "impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr", "platform"],
      "activity_id");
    await add("people", "people",
      ["person_id", "person_name", "person_type", "first_seen_at", "first_touch_source", "first_campaign_id", "owner_id"], "person_id");
    await add("interactions", "interactions",
      ["interaction_id", "person_id", "campaign_id", "occurred_at", "event_type", "detail"], "interaction_id");
    await add("registrations", "registrations",
      ["registration_id", "person_id", "campaign_id", "registered_at"], "registration_id");
    await add("registration_history", "registration_history",
      ["history_id", "registration_id", "person_id", "campaign_id", "effective_at", "status"], "history_id");
    await add("checkins", "checkins",
      ["event_id", "person_id", "registration_id", "campaign_id", "occurred_at", "result", "verification", "source"], "event_id");

    for (const [id, name] of team) {
      await tx.query(`insert into team (owner_id, owner_name) values ($1,$2) on conflict (owner_id) do nothing`, [id, name]);
    }
    for (const q of quality) {
      await tx.query(
        `insert into data_quality (table_name, raw_rows, loaded_rows, duplicates_removed) values ($1,$2,$3,$4)`,
        [q.table_name, q.raw_rows, q.loaded_rows, q.duplicates_removed],
      );
    }
    await seedTasks(tx);
    await tx.query(`insert into meta (key, value) values ('data_version', (extract(epoch from now())*1000)::bigint::text), ('seeded_at', now()::text)`);
    await tx.query(
      `insert into settings (key, value) values ('showup_assumption','0.75'), ('walkin_share_assumption','0.05'), ('diminishing_returns_beta','0.7')`,
    );
    await tx.query(
      `insert into activity_log (actor, action, entity, entity_id, detail) values ('system','seed','dataset','attendee', $1)`,
      [JSON.stringify({ quality })],
    );
  });
}

async function seedTasks(tx: Tx) {
  const tasks = [
    ["Brief 15 new campus ambassadors on referral script", "C01", "Meera Iyer", "2025-02-05", "done", "high"],
    ["Sign MoUs with 5 more college cultural clubs", "C04", "Meera Iyer", "2025-02-20", "done", "high"],
    ["Refresh Paid Social creatives (lineup teaser)", "C02", "Arjun Verma", "2025-03-05", "done", "medium"],
    ["Audit creator posts: link tracking + promo codes", "C03", "Nisha Rao", "2025-03-12", "in_progress", "medium"],
    ["Launch 'bring 3 friends' referral reward", "C05", "Dev Malhotra", "2025-03-01", "done", "high"],
    ["Publish FAQ + schedule page for SEO", "C06", "Arjun Verma", "2025-03-18", "done", "low"],
    ["WhatsApp reminder to all confirmed registrants (T-2)", null, "Dev Malhotra", "2025-04-10", "done", "high"],
    ["Release 88 waitlisted registrations before event", null, "Meera Iyer", "2025-04-09", "todo", "high"],
    ["Post-event: reconcile manual vs scanner check-ins", null, "Nisha Rao", "2025-04-16", "todo", "medium"],
  ];
  for (const [title, cid, owner, due, status, prio] of tasks) {
    await tx.query(
      `insert into tasks (title, campaign_id, owner_name, due_date, status, priority, source, created_at, updated_at) values ($1,$2,$3,$4,$5,$6,'seed', $7, $7)`,
      [title, cid, owner, due, status, prio, `${due} 09:00:00`],
    );
  }
}

/* ------------------------------------------------------------------ helpers */

export async function bumpDataVersion(tx: Tx) {
  await tx.query(`update meta set value = (value::bigint + 1)::text where key = 'data_version'`);
}

export async function logActivity(tx: Tx, actor: string, action: string, entity: string, entityId: string | number, detail: unknown) {
  await tx.query(
    `insert into activity_log (actor, action, entity, entity_id, detail) values ($1,$2,$3,$4,$5)`,
    [actor, action, entity, String(entityId), JSON.stringify(detail ?? {})],
  );
}

/** Drop everything and reload the original provided dataset (keeps nothing user-created). */
export async function resetDatabase() {
  const db = await getDb();
  await db.exec(`
    drop view if exists v_campaign_daily, v_external_people, v_registration_latest_status, v_verified_external_visitors;
    drop table if exists meta, settings, event, team, targets, campaigns, daily_marketing, people, interactions,
      registrations, registration_history, checkins, data_quality, tasks, pending_actions, activity_log cascade;`);
  await db.exec(SCHEMA_SQL);
  await db.exec(VIEWS_SQL);
  await seedAll(db);
  (globalThis as any).__gcSnap = undefined;
}

/** Run an arbitrary read-only SELECT (used by the AI copilot for ad-hoc questions). */
export async function readOnlyQuery(sqlText: string, maxRows = 200) {
  const cleaned = sqlText.trim().replace(/;+\s*$/, "");
  if (!/^(select|with)\b/i.test(cleaned)) throw new Error("Only SELECT/WITH queries are allowed.");
  if (cleaned.includes(";")) throw new Error("Only a single statement is allowed.");
  if (/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|vacuum|call|do)\b/i.test(cleaned.replace(/'[^']*'/g, "")))
    throw new Error("Write/DDL keywords are not allowed in read-only queries.");
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.query("set transaction read only");
    await tx.query("set local statement_timeout = 5000");
    const rows = await tx.query(`select * from (${cleaned}) as q limit ${maxRows + 1}`);
    return { rows: rows.slice(0, maxRows), truncated: rows.length > maxRows };
  });
}
