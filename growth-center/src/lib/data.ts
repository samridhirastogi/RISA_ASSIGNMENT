import { getDb, Row } from "./db";

export interface Snapshot {
  version: string;
  event: Row;
  targets: Row[];
  campaigns: Row[];
  daily: Row[];
  people: Row[];
  interactions: Row[];
  registrations: Row[];
  history: Row[];
  checkins: Row[];
  settings: Record<string, string>;
  dataQuality: Row[];
}

const g = globalThis as unknown as { __gcSnap?: Snapshot };

/** Loads every source table into memory. Cached until any write bumps meta.data_version. */
export async function loadSnapshot(): Promise<Snapshot> {
  const db = await getDb();
  const v = (await db.query<{ value: string }>(`select value from meta where key='data_version'`))[0]?.value ?? "0";
  if (g.__gcSnap && g.__gcSnap.version === v) return g.__gcSnap;
  const [event, targets, campaigns, daily, people, interactions, registrations, history, checkins, settings, dq] =
    await Promise.all([
      db.query(`select * from event limit 1`),
      db.query(`select * from targets order by effective_at`),
      db.query(`select * from campaigns order by campaign_id`),
      db.query(`select * from daily_marketing order by activity_date, activity_id`),
      db.query(`select person_id, person_type, first_seen_at, first_touch_source, first_campaign_id from people`),
      db.query(`select person_id, campaign_id, occurred_at, event_type from interactions`),
      db.query(`select registration_id, person_id, campaign_id, registered_at from registrations`),
      db.query(`select history_id, registration_id, person_id, campaign_id, effective_at, status from registration_history order by effective_at, history_id`),
      db.query(`select event_id, person_id, registration_id, campaign_id, occurred_at, result, verification, source from checkins`),
      db.query(`select key, value from settings`),
      db.query(`select * from data_quality order by table_name`),
    ]);
  const snap: Snapshot = {
    version: v,
    event: event[0],
    targets,
    campaigns,
    daily: daily.map((d) => ({
      ...d,
      impressions: +d.impressions, clicks: +d.clicks, reported_reach: +d.reported_reach,
      landing_page_sessions: +d.landing_page_sessions, registration_starts: +d.registration_starts,
      marketing_spend_inr: +d.marketing_spend_inr,
    })),
    people,
    interactions,
    registrations,
    history,
    checkins,
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    dataQuality: dq,
  };
  g.__gcSnap = snap;
  return snap;
}

export async function latestDataDate(snap: Snapshot) {
  return snap.event?.history_end ?? "2025-04-20";
}
