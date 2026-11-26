// Timestamps are stored as IST wall-clock text 'YYYY-MM-DD HH:MM:SS' (source data is all +05:30),
// dates as 'YYYY-MM-DD'. Lexicographic comparison == chronological comparison, which keeps
// "as-of end of day" snapshot filtering trivial and identical on PGlite and Postgres.

export const SCHEMA_SQL = `
create table if not exists meta (key text primary key, value text not null);
create table if not exists settings (key text primary key, value text not null);

create table if not exists event (
  event_name text, history_start text, history_end text,
  event_starts_at text, event_ends_at text, timezone text, currency text
);

create table if not exists team (owner_id text primary key, owner_name text not null);

create table if not exists targets (
  target_version text primary key,
  effective_at text not null,
  identified_external_people_goal int not null,
  registration_goal int not null,
  unique_external_visitors_goal int not null,
  marketing_budget_inr int not null
);

create table if not exists campaigns (
  campaign_id text primary key,
  campaign_name text not null,
  channel text,
  target_audience text,
  objective text,
  owner_id text,
  owner_name text,
  created_at text,
  planned_start_at text,
  planned_end_at text,
  status text not null default 'active',          -- active | paused | stopped | planned
  budget_inr int not null default 0,              -- planned allocation (simulated, editable)
  notes text
);

create table if not exists daily_marketing (
  activity_id text primary key,
  campaign_id text not null,
  activity_date text not null,
  impressions int not null default 0,
  clicks int not null default 0,
  reported_reach int not null default 0,
  landing_page_sessions int not null default 0,
  registration_starts int not null default 0,
  marketing_spend_inr int not null default 0,
  platform text,
  origin text not null default 'dataset'           -- dataset | manual
);
create index if not exists ix_dm_c on daily_marketing (campaign_id, activity_date);

create table if not exists people (
  person_id text primary key,
  person_name text,
  person_type text not null,                       -- external | internal | staff | test
  first_seen_at text,
  first_touch_source text,
  first_campaign_id text,
  owner_id text
);

create table if not exists interactions (
  interaction_id text primary key,
  person_id text not null,
  campaign_id text,
  occurred_at text not null,
  event_type text not null,
  detail text
);
create index if not exists ix_int_p on interactions (person_id);

create table if not exists registrations (
  registration_id text primary key,
  person_id text not null,
  campaign_id text,
  registered_at text not null
);

create table if not exists registration_history (
  history_id text primary key,
  registration_id text not null,
  person_id text not null,
  campaign_id text,
  effective_at text not null,
  status text not null                             -- interested | confirmed | cancelled | waitlisted
);
create index if not exists ix_rh_r on registration_history (registration_id, effective_at);

create table if not exists checkins (
  event_id text primary key,
  person_id text,
  registration_id text,
  campaign_id text,
  occurred_at text not null,
  result text not null,                            -- admitted | denied | pending
  verification text not null,                      -- verified | unverified
  source text                                      -- scanner | manual
);

create table if not exists data_quality (
  table_name text primary key, raw_rows int, loaded_rows int, duplicates_removed int
);

create table if not exists tasks (
  id serial primary key,
  title text not null,
  description text,
  campaign_id text,
  owner_name text,
  due_date text,
  status text not null default 'todo',             -- todo | in_progress | blocked | done
  priority text not null default 'medium',         -- high | medium | low
  source text not null default 'manual',           -- manual | ai_copilot | insight | seed
  linked_insight text,
  created_at text not null default to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
  updated_at text not null default to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists pending_actions (
  id text primary key,
  kind text not null,                              -- create_task | update_campaign | update_task
  payload text not null,
  rationale text,
  status text not null default 'pending',          -- pending | confirmed | rejected
  created_at text not null default to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
  resolved_at text,
  result text
);

create table if not exists activity_log (
  id serial primary key,
  at text not null default to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
  actor text not null,
  action text not null,
  entity text not null,
  entity_id text,
  detail text
);
`;

export const VIEWS_SQL = `
create or replace view v_campaign_daily as
  select d.*, c.campaign_name, c.channel, c.owner_name
  from daily_marketing d left join campaigns c using (campaign_id);

create or replace view v_external_people as
  select p.*, c.campaign_name as first_campaign_name
  from people p left join campaigns c on c.campaign_id = p.first_campaign_id
  where p.person_type = 'external';

create or replace view v_registration_latest_status as
  select distinct on (h.registration_id)
    h.registration_id, h.person_id, h.campaign_id, c.campaign_name, h.status, h.effective_at as status_since,
    r.registered_at, p.person_type
  from registration_history h
  join registrations r on r.registration_id = h.registration_id
  join people p on p.person_id = h.person_id
  left join campaigns c on c.campaign_id = h.campaign_id
  order by h.registration_id, h.effective_at desc, h.history_id desc;

create or replace view v_verified_external_visitors as
  select k.person_id,
         min(k.occurred_at) as first_admitted_at,
         count(distinct substr(k.occurred_at,1,10))::int as days_attended,
         max(k.registration_id) as registration_id,
         max(k.campaign_id) as campaign_id,
         max(c.campaign_name) as campaign_name,
         bool_or(k.source = 'scanner') as seen_by_scanner,
         bool_or(k.source = 'manual') as seen_manually
  from checkins k
  join people p on p.person_id = k.person_id and p.person_type = 'external'
  left join campaigns c on c.campaign_id = k.campaign_id
  where k.result = 'admitted' and k.verification = 'verified'
  group by k.person_id;
`;
