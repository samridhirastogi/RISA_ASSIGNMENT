/**
 * Metrics engine — single source of truth for the dashboard, the decision rules and the AI copilot.
 *
 * Counting rules (from the dataset's Read-me / Field guide):
 *  - Snapshot "as of D" = everything with timestamp <= D 23:59:59 IST. No later outcome leaks into earlier snapshots.
 *  - Duplicate source IDs (import retries) are removed at load (primary keys).
 *  - Only person_type = 'external' counts toward people/registration/visitor goals.
 *  - A visitor = distinct external person with >= 1 check-in that is result='admitted' AND verification='verified'.
 *    Denied / pending / unverified observations alone are not attendance. Manual + scanner records are unioned by person.
 *  - Registration status as of D = latest registration_history version with effective_at <= D.
 *  - Campaign attribution = recorded acquisition source (registrations.campaign_id; check-ins carry the same id).
 *    Identified people are attributed by their fixed first-touch campaign. Walk-ins have no campaign.
 *  - Daily marketing counts are anonymous events: summed reach / clicks are NOT unique people.
 */
import type { Snapshot } from "./data";

export const RULES = {
  minSpendInr: 5000,
  minRegistrations: 25,
  scaleRatio: 0.8, // efficiency <= 0.8x blended cost  -> SCALE candidate
  fixRatio: 1.3, // efficiency >= 1.3x blended cost   -> FIX
  stopRatio: 2.0, // efficiency >= 2.0x blended cost  -> STOP
  stageGapRel: 0.1, // a funnel stage >= 10% (relative) below blended = bottleneck
  momentumWindowDays: 14,
};

export type Verdict = "SCALE" | "MAINTAIN" | "FIX" | "STOP" | "TOO_EARLY" | "PAUSED";

const sdiv = (a: number, b: number) => (b ? a / b : null);
const r1 = (x: number | null, d = 1) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

export function addDays(date: string, n: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}
export function weekStart(date: string) {
  const d = new Date(date.slice(0, 10) + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

interface Counts {
  spend: number; impressions: number; clicks: number; reach: number; sessions: number; regStartsAnon: number;
  identified: number; engaged: number; regStartPeople: number; registered: number;
  confirmed: number; cancelled: number; waitlisted: number; interested: number; attendees: number;
  optOuts: number; emailsSent: number; emailsOpened: number; emailClicks: number;
}
const zero = (): Counts => ({
  spend: 0, impressions: 0, clicks: 0, reach: 0, sessions: 0, regStartsAnon: 0, identified: 0, engaged: 0,
  regStartPeople: 0, registered: 0, confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, attendees: 0,
  optOuts: 0, emailsSent: 0, emailsOpened: 0, emailClicks: 0,
});

function rates(c: Counts) {
  return {
    ctr: sdiv(c.clicks, c.impressions),
    clickToSession: sdiv(c.sessions, c.clicks),
    clickToIdentified: sdiv(c.identified, c.clicks),
    identifiedToRegistered: sdiv(c.registered, c.identified),
    registeredToConfirmed: sdiv(c.confirmed, c.registered),
    confirmedToAttended: sdiv(c.attendees, c.confirmed),
    registeredToAttended: sdiv(c.attendees, c.registered),
    cancellationRate: sdiv(c.cancelled, c.registered),
    optOutRate: sdiv(c.optOuts, c.emailsSent),
  };
}
function costs(c: Counts) {
  return {
    perClick: sdiv(c.spend, c.clicks),
    perIdentified: sdiv(c.spend, c.identified),
    perRegistration: sdiv(c.spend, c.registered),
    perConfirmed: sdiv(c.spend, c.confirmed),
    perAttendee: sdiv(c.spend, c.attendees),
  };
}

export function computeMetrics(snap: Snapshot, asOfInput?: string) {
  const ev = snap.event;
  const eventStartDate = String(ev.event_starts_at).slice(0, 10);
  const eventEndDate = String(ev.event_ends_at).slice(0, 10);
  const asOf = (asOfInput && /^\d{4}-\d{2}-\d{2}$/.test(asOfInput) ? asOfInput : ev.history_end) as string;
  const cutoff = `${asOf} 23:59:59`;
  const phase = asOf < eventStartDate ? "pre_event" : asOf <= eventEndDate ? "event" : "post_event";
  const attendanceKnown = phase !== "pre_event";

  const ptype = new Map<string, string>();
  for (const p of snap.people) ptype.set(p.person_id, p.person_type);
  const isExt = (pid: string | null) => !!pid && ptype.get(pid) === "external";

  const camps = snap.campaigns;
  const by = new Map<string, Counts>(camps.map((c) => [c.campaign_id, zero()]));
  const get = (cid: string | null) => {
    if (!cid) return null;
    if (!by.has(cid)) by.set(cid, zero());
    return by.get(cid)!;
  };

  // --- anonymous daily marketing
  const dailyIn = snap.daily.filter((d) => d.activity_date <= asOf);
  for (const d of dailyIn) {
    const c = get(d.campaign_id)!;
    c.spend += d.marketing_spend_inr; c.impressions += d.impressions; c.clicks += d.clicks;
    c.reach += d.reported_reach; c.sessions += d.landing_page_sessions; c.regStartsAnon += d.registration_starts;
  }

  // --- identified people (first-touch attribution)
  let identifiedTotal = 0, identifiedWalkIn = 0;
  for (const p of snap.people) {
    if (p.person_type !== "external" || !p.first_seen_at || p.first_seen_at > cutoff) continue;
    identifiedTotal++;
    const c = get(p.first_campaign_id);
    if (c) c.identified++; else identifiedWalkIn++;
  }

  // --- identified engagement (action-context attribution)
  const sets = new Map<string, Record<string, Set<string>>>();
  for (const i of snap.interactions) {
    if (i.occurred_at > cutoff || !isExt(i.person_id) || !i.campaign_id) continue;
    let s = sets.get(i.campaign_id);
    if (!s) sets.set(i.campaign_id, (s = {}));
    (s[i.event_type] ??= new Set()).add(i.person_id);
  }
  for (const [cid, s] of sets) {
    const c = get(cid)!;
    const engaged = new Set([...(s.brochure_download ?? []), ...(s.event_question_submitted ?? [])]);
    c.engaged = engaged.size;
    c.regStartPeople = s.registration_start?.size ?? 0;
    c.optOuts = s.opted_out?.size ?? 0;
    c.emailsSent = s.nurture_email_sent?.size ?? 0;
    c.emailsOpened = s.nurture_email_opened?.size ?? 0;
    c.emailClicks = s.nurture_email_clicked?.size ?? 0;
  }

  // --- registrations + latest status as of cutoff
  const regs = snap.registrations.filter((r) => r.registered_at <= cutoff && isExt(r.person_id));
  const regIds = new Set(regs.map((r) => r.registration_id));
  const latest = new Map<string, string>();
  for (const h of snap.history) if (h.effective_at <= cutoff && regIds.has(h.registration_id)) latest.set(h.registration_id, h.status);
  const regPersonByCamp = new Map<string, Set<string>>();
  const statusTotals: Record<string, number> = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 };
  for (const r of regs) {
    const cid = r.campaign_id ?? "_none";
    if (!regPersonByCamp.has(cid)) regPersonByCamp.set(cid, new Set());
    regPersonByCamp.get(cid)!.add(r.person_id);
    const st = latest.get(r.registration_id) ?? "interested";
    statusTotals[st] = (statusTotals[st] ?? 0) + 1;
    const c = get(r.campaign_id);
    if (c) (c as any)[st] = ((c as any)[st] ?? 0) + 1;
  }
  for (const [cid, s] of regPersonByCamp) { const c = get(cid === "_none" ? null : cid); if (c) c.registered = s.size; }
  const registeredPeople = new Set(regs.map((r) => r.person_id)).size;

  // --- attendance (verified admissions only)
  const chk = snap.checkins.filter((k) => k.occurred_at <= cutoff);
  const visitor = new Map<string, { cid: string | null; reg: string | null; days: Set<string>; scanner: boolean; manual: boolean }>();
  let excludedNonExternal = 0, deniedEvents = 0, pendingEvents = 0;
  const deniedPeople = new Set<string>();
  for (const k of chk) {
    const ok = k.result === "admitted" && k.verification === "verified";
    if (!ok) {
      if (k.result === "denied") { deniedEvents++; if (k.person_id) deniedPeople.add(k.person_id); }
      else pendingEvents++;
      continue;
    }
    if (!isExt(k.person_id)) { excludedNonExternal++; continue; }
    let v = visitor.get(k.person_id);
    if (!v) visitor.set(k.person_id, (v = { cid: k.campaign_id, reg: k.registration_id, days: new Set(), scanner: false, manual: false }));
    v.cid ??= k.campaign_id; v.reg ??= k.registration_id;
    v.days.add(k.occurred_at.slice(0, 10));
    if (k.source === "manual") v.manual = true; else v.scanner = true;
  }
  let walkIns = 0, bothDays = 0, manualOnly = 0;
  for (const v of visitor.values()) {
    const c = get(v.cid);
    if (c) c.attendees++; else walkIns++;
    if (v.days.size > 1) bothDays++;
    if (v.manual && !v.scanner) manualOnly++;
  }
  const deniedThenAdmitted = [...deniedPeople].filter((p) => visitor.has(p)).length;

  // --- totals across campaigns
  const tot = zero();
  for (const c of by.values()) for (const k of Object.keys(tot) as (keyof Counts)[]) tot[k] += c[k];
  const blendedRates = rates(tot);
  const blendedCosts = costs(tot);

  // --- momentum windows
  const w = RULES.momentumWindowDays;
  const winStart = addDays(asOf, -w + 1), prevStart = addDays(asOf, -2 * w + 1), prevEnd = addDays(asOf, -w);
  const inWin = (ts: string, a: string, b: string) => ts.slice(0, 10) >= a && ts.slice(0, 10) <= b;
  const momentum = new Map<string, { spendNow: number; spendPrev: number; regsNow: number; regsPrev: number }>();
  const mom = (cid: string) => {
    if (!momentum.has(cid)) momentum.set(cid, { spendNow: 0, spendPrev: 0, regsNow: 0, regsPrev: 0 });
    return momentum.get(cid)!;
  };
  for (const d of dailyIn) {
    if (inWin(d.activity_date, winStart, asOf)) mom(d.campaign_id).spendNow += d.marketing_spend_inr;
    else if (inWin(d.activity_date, prevStart, prevEnd)) mom(d.campaign_id).spendPrev += d.marketing_spend_inr;
  }
  for (const r of regs) {
    if (!r.campaign_id) continue;
    if (inWin(r.registered_at, winStart, asOf)) mom(r.campaign_id).regsNow++;
    else if (inWin(r.registered_at, prevStart, prevEnd)) mom(r.campaign_id).regsPrev++;
  }

  // --- efficiency metric + verdicts
  const effName = attendanceKnown ? "cost_per_verified_attendee" : "cost_per_confirmed_registration";
  const effOf = (c: Counts) => (attendanceKnown ? sdiv(c.spend, c.attendees) : sdiv(c.spend, c.confirmed));
  const blendedEff = effOf(tot);
  const stageKeys: [keyof ReturnType<typeof rates>, string][] = [
    ["ctr", "impression → click (CTR)"],
    ["clickToIdentified", "click → identified person"],
    ["identifiedToRegistered", "identified → registered"],
    ["registeredToConfirmed", "registered → confirmed"],
    ...(attendanceKnown ? ([["confirmedToAttended", "confirmed → verified attendance"]] as [keyof ReturnType<typeof rates>, string][]) : []),
  ];

  const campaigns = camps.map((meta) => {
    const c = by.get(meta.campaign_id) ?? zero();
    const rt = rates(c), cs = costs(c);
    const eff = effOf(c);
    const ratio = eff != null && blendedEff ? eff / blendedEff : null;
    const stageGaps = stageKeys
      .map(([k, label]) => {
        const v = rt[k], b = blendedRates[k];
        return { stage: label, key: k, value: v, blended: b, relGap: v != null && b ? v / b - 1 : null };
      })
      .filter((s) => s.relGap != null);
    const worst = [...stageGaps].sort((a, b) => a.relGap! - b.relGap!)[0];
    const bottleneck = worst && worst.relGap! <= -RULES.stageGapRel ? worst : null;
    const reasons: string[] = [];
    let verdict: Verdict;
    const effLabel = attendanceKnown ? "cost per verified attendee" : "cost per confirmed registration";
    if (meta.status === "paused" || meta.status === "stopped") {
      verdict = "PAUSED";
      reasons.push(`Campaign status is '${meta.status}'.`);
    } else if (c.spend < RULES.minSpendInr && c.registered < RULES.minRegistrations) {
      verdict = "TOO_EARLY";
      reasons.push(`Not enough evidence yet: spend ₹${c.spend.toLocaleString("en-IN")} (< ₹${RULES.minSpendInr}) and ${c.registered} registrations (< ${RULES.minRegistrations}).`);
    } else if (ratio == null) {
      verdict = c.spend > 0 ? "FIX" : "TOO_EARLY";
      reasons.push(c.spend > 0 ? `Spend of ₹${c.spend} with zero ${attendanceKnown ? "verified attendees" : "confirmed registrations"}.` : "No spend or outcomes yet.");
    } else if (ratio >= RULES.stopRatio) {
      verdict = "STOP";
      reasons.push(`${effLabel} ₹${Math.round(eff!)} is ${ratio.toFixed(2)}× the blended ₹${Math.round(blendedEff!)} (stop threshold ${RULES.stopRatio}×).`);
    } else if (ratio >= RULES.fixRatio || (bottleneck && ratio > 1)) {
      verdict = "FIX";
      reasons.push(`${effLabel} ₹${Math.round(eff!)} is ${ratio.toFixed(2)}× blended ₹${Math.round(blendedEff!)} (fix threshold ${RULES.fixRatio}×).`);
    } else if (ratio <= RULES.scaleRatio) {
      verdict = "SCALE";
      reasons.push(`${effLabel} ₹${Math.round(eff!)} is only ${ratio.toFixed(2)}× blended ₹${Math.round(blendedEff!)} (scale threshold ≤ ${RULES.scaleRatio}×).`);
      if (bottleneck) reasons.push("Scale while fixing the stage below — it caps how far extra budget can go.");
    } else {
      verdict = "MAINTAIN";
      reasons.push(`${effLabel} ₹${Math.round(eff!)} is ${ratio.toFixed(2)}× blended — within the normal band.`);
    }
    if (bottleneck)
      reasons.push(`Bottleneck: ${bottleneck.stage} at ${(bottleneck.value! * 100).toFixed(1)}% vs blended ${(bottleneck.blended! * 100).toFixed(1)}% (${Math.round(bottleneck.relGap! * 100)}%).`);
    const m = momentum.get(meta.campaign_id) ?? { spendNow: 0, spendPrev: 0, regsNow: 0, regsPrev: 0 };
    const cprNow = sdiv(m.spendNow, m.regsNow), cprPrev = sdiv(m.spendPrev, m.regsPrev);
    return {
      campaign_id: meta.campaign_id,
      campaign_name: meta.campaign_name,
      channel: meta.channel,
      owner_name: meta.owner_name,
      status: meta.status,
      budget_inr: +meta.budget_inr,
      budget_used_pct: r1(sdiv(c.spend, +meta.budget_inr)! * 100),
      ...c,
      leakage_identified_not_registered: Math.max(0, c.identified - c.registered),
      rates: rt,
      costs: cs,
      efficiency: { metric: effName, value: eff, blended: blendedEff, ratio: r1(ratio, 2) },
      verdict,
      reasons,
      bottleneck: bottleneck ? { stage: bottleneck.stage, value: bottleneck.value, blended: bottleneck.blended, relGap: bottleneck.relGap } : null,
      stageGaps,
      momentum: {
        window_days: w,
        registrations_last: m.regsNow, registrations_prev: m.regsPrev,
        spend_last: m.spendNow, spend_prev: m.spendPrev,
        cpr_last: cprNow, cpr_prev: cprPrev,
        registrations_change_pct: m.regsPrev ? r1(((m.regsNow - m.regsPrev) / m.regsPrev) * 100) : null,
      },
    };
  });

  // --- targets in effect
  const tv = [...snap.targets].filter((t) => t.effective_at <= cutoff).pop() ?? snap.targets[0];
  const attendees = visitor.size;
  const vsTarget = {
    identified: { actual: identifiedTotal, goal: +tv.identified_external_people_goal },
    registrations: { actual: registeredPeople, goal: +tv.registration_goal },
    visitors: { actual: attendees, goal: +tv.unique_external_visitors_goal },
    budget: { actual: tot.spend, goal: +tv.marketing_budget_inr },
  };

  // --- weekly series
  const weeks = new Map<string, any>();
  const wk = (d: string) => {
    const k = weekStart(d);
    if (!weeks.has(k)) weeks.set(k, { week: k, spend: 0, registrations: 0, identified: 0, clicks: 0, byCampaign: {} as Record<string, number> });
    return weeks.get(k);
  };
  for (const d of dailyIn) { const x = wk(d.activity_date); x.spend += d.marketing_spend_inr; x.clicks += d.clicks; }
  for (const r of regs) { const x = wk(r.registered_at); x.registrations++; if (r.campaign_id) x.byCampaign[r.campaign_id] = (x.byCampaign[r.campaign_id] ?? 0) + 1; }
  for (const p of snap.people) if (p.person_type === "external" && p.first_seen_at && p.first_seen_at <= cutoff) wk(p.first_seen_at).identified++;
  const histStart = ev.history_start as string;
  const totalDays = Math.max(1, daysBetween(histStart, eventStartDate));
  let cum = 0, cumSpend = 0;
  const weekly = [...weeks.values()].sort((a, b) => (a.week < b.week ? -1 : 1)).map((x) => {
    cum += x.registrations; cumSpend += x.spend;
    const end = addDays(x.week, 6) > asOf ? asOf : addDays(x.week, 6);
    const frac = Math.min(1, Math.max(0, daysBetween(histStart, end) / totalDays));
    return { ...x, week_end: end, cum_registrations: cum, cum_spend: cumSpend, target_pace: Math.round(frac * vsTarget.registrations.goal), cost_per_registration: sdiv(x.spend, x.registrations) };
  });

  // --- projection to event
  const daysLeft = Math.max(0, daysBetween(asOf, eventStartDate));
  const regsLast = regs.filter((r) => inWin(r.registered_at, winStart, asOf)).length;
  const spendLast = dailyIn.filter((d) => inWin(d.activity_date, winStart, asOf)).reduce((s, d) => s + d.marketing_spend_inr, 0);
  const showup = parseFloat(snap.settings.showup_assumption ?? "0.75");
  const walkShare = parseFloat(snap.settings.walkin_share_assumption ?? "0.05");
  const confirmRate = sdiv(statusTotals.confirmed, registeredPeople) ?? 0.9;
  let projection: any;
  if (phase === "pre_event") {
    const projRegs = Math.round(registeredPeople + (regsLast / w) * daysLeft);
    const projConfirmed = Math.round(projRegs * confirmRate);
    const projVisitors = Math.round((projConfirmed * showup) / (1 - walkShare));
    projection = {
      basis: "assumption",
      days_to_event: daysLeft,
      registrations_run_rate_per_day: r1(regsLast / w),
      projected_registrations: projRegs,
      required_registrations_per_day: daysLeft ? r1((vsTarget.registrations.goal - registeredPeople) / daysLeft) : null,
      projected_confirmed: projConfirmed,
      projected_visitors: projVisitors,
      projected_spend: Math.round(tot.spend + (spendLast / w) * daysLeft),
      assumptions: {
        run_rate: `Last ${w} days of registrations (${regsLast}) continue linearly to ${eventStartDate}.`,
        confirm_rate: `Current confirmed / registered = ${(confirmRate * 100).toFixed(1)}%.`,
        showup: `Show-up rate of confirmed registrants = ${(showup * 100).toFixed(0)}% (editable assumption — attendance is unknown before the event).`,
        walkins: `Walk-ins = ${(walkShare * 100).toFixed(0)}% of visitors (editable assumption).`,
      },
    };
  } else {
    projection = { basis: "actual", days_to_event: 0, projected_registrations: registeredPeople, projected_visitors: attendees, projected_spend: tot.spend };
  }

  const funnel = [
    { stage: "Impressions", value: tot.impressions, kind: "anonymous events" },
    { stage: "Clicks", value: tot.clicks, kind: "anonymous events" },
    { stage: "Landing sessions", value: tot.sessions, kind: "anonymous events" },
    { stage: "Identified people", value: tot.identified, kind: "distinct external people (campaign-attributed)" },
    { stage: "Registered", value: tot.registered, kind: "distinct external people" },
    { stage: "Confirmed", value: tot.confirmed, kind: "latest status as of date" },
    { stage: "Verified attendees", value: attendanceKnown ? tot.attendees : null, kind: "distinct verified external visitors (registered)" },
  ];

  return {
    as_of: asOf,
    phase,
    event: { name: ev.event_name, starts: ev.event_starts_at, ends: ev.event_ends_at, history_start: ev.history_start, history_end: ev.history_end },
    target_version: tv.target_version,
    target_effective_at: tv.effective_at,
    targets_history: snap.targets,
    vsTarget,
    totals: {
      ...tot,
      identified_total_external: identifiedTotal,
      identified_walk_in: identifiedWalkIn,
      registered_people: registeredPeople,
      status: statusTotals,
      unique_verified_visitors: attendees,
      visitors_from_campaigns: attendees - walkIns,
      walk_in_visitors: walkIns,
      visitors_both_days: bothDays,
      visitors_manual_only: manualOnly,
    },
    blended: { rates: blendedRates, costs: blendedCosts, efficiency_metric: effName, efficiency_value: blendedEff },
    funnel,
    campaigns,
    weekly,
    projection,
    exclusions: {
      admitted_non_external_events: excludedNonExternal,
      denied_events: deniedEvents,
      pending_or_unverified_events: pendingEvents,
      denied_then_later_admitted_people: deniedThenAdmitted,
      duplicate_ids_removed: snap.dataQuality,
    },
    assumptions: { showup_assumption: showup, walkin_share_assumption: walkShare },
    rules: RULES,
  };
}

export type Metrics = ReturnType<typeof computeMetrics>;

/**
 * Budget reallocation simulator. Expected attendees per campaign modelled as a·spend^β (diminishing returns),
 * calibrated so the curve passes through each campaign's current (spend, attendees) point.
 * Pre-event, "attendees" = confirmed × show-up assumption. β is an editable assumption (default 0.7).
 */
export function simulateReallocation(m: Metrics, moves: { from: string; to: string; amount: number }[], beta = 0.7) {
  const base = new Map(
    m.campaigns.map((c) => {
      const att = m.phase === "pre_event" ? c.confirmed * m.assumptions.showup_assumption : c.attendees;
      return [c.campaign_id, { name: c.campaign_name, spend: c.spend, att }];
    }),
  );
  const newSpend = new Map([...base].map(([k, v]) => [k, v.spend]));
  const errors: string[] = [];
  for (const mv of moves) {
    if (!base.has(mv.from) || !base.has(mv.to)) { errors.push(`Unknown campaign in move ${mv.from}→${mv.to}`); continue; }
    const avail = newSpend.get(mv.from)!;
    const amt = Math.min(mv.amount, avail);
    if (amt < mv.amount) errors.push(`${mv.from} only has ₹${avail} of spend to move; capped.`);
    newSpend.set(mv.from, avail - amt);
    newSpend.set(mv.to, newSpend.get(mv.to)! + amt);
  }
  const rows = [...base].map(([cid, b]) => {
    const s1 = newSpend.get(cid)!;
    let att1 = b.att;
    if (b.spend > 0 && b.att > 0) att1 = (b.att / Math.pow(b.spend, beta)) * Math.pow(Math.max(0, s1), beta);
    else if (s1 !== b.spend) errors.push(`${b.name} has no spend/attendee history to calibrate — its change is not modelled.`);
    return {
      campaign_id: cid, campaign_name: b.name, spend_before: b.spend, spend_after: s1,
      attendees_before: Math.round(b.att), attendees_after: Math.round(att1), delta: Math.round(att1 - b.att),
      marginal_cost_per_attendee: b.spend > 0 && b.att > 0 ? Math.round(b.spend / (beta * b.att)) : null,
    };
  });
  const before = rows.reduce((s, r) => s + r.attendees_before, 0);
  const after = rows.reduce((s, r) => s + r.attendees_after, 0);
  return {
    beta,
    basis: m.phase === "pre_event" ? `expected attendees = confirmed × ${m.assumptions.showup_assumption} show-up (assumption)` : "actual verified attendees",
    rows,
    total_before: before,
    total_after: after,
    net_change: after - before,
    warnings: errors,
    caveat:
      "Directional estimate only: assumes each channel's response curve keeps its observed efficiency with diminishing returns (β). It is a model, not evidence of incremental impact — validate with a time-boxed test.",
  };
}
