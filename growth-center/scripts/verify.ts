/**
 * Verifies the metrics engine against figures computed independently (pandas) from the original dataset.
 * Run on a freshly seeded / reset database:  npm run verify
 */
import { loadSnapshot } from "../src/lib/data";
import { computeMetrics, simulateReallocation } from "../src/lib/metrics";

let fails = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = typeof want === "number" ? Math.abs(Number(got) - want) < 0.5 : got === want;
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: ${got}${ok ? "" : `  (expected ${want})`}`);
};

(async () => {
  const s = await loadSnapshot();
  const m = computeMetrics(s, "2025-04-20");
  eq("unique verified external visitors", m.totals.unique_verified_visitors, 2050);
  eq("walk-in visitors", m.totals.walk_in_visitors, 125);
  eq("registered external people", m.totals.registered_people, 2800);
  eq("identified external people", m.totals.identified_total_external, 3625);
  eq("confirmed (latest status)", m.totals.status.confirmed, 2500);
  eq("cancelled", m.totals.status.cancelled, 183);
  eq("waitlisted", m.totals.status.waitlisted, 88);
  eq("spend (net, deduped)", m.totals.spend, 274000);
  eq("visitors both days", m.totals.visitors_both_days, 725);
  eq("denied events", m.exclusions.denied_events, 50);
  eq("pending/unverified events", m.exclusions.pending_or_unverified_events, 30);
  eq("non-external admissions excluded", m.exclusions.admitted_non_external_events, 40);
  eq("target plan in effect", m.target_version, "Attendee revised plan");
  const c = Object.fromEntries(m.campaigns.map((x) => [x.campaign_name, x]));
  eq("Paid Social attendees", c["Paid Social"].attendees, 340);
  eq("Paid Social ₹/attendee", Math.round(c["Paid Social"].costs.perAttendee!), 274);
  eq("Creator Partners verdict", c["Creator Partners"].verdict, "STOP");
  eq("Student Referrals verdict", c["Student Referrals"].verdict, "SCALE");
  eq("College Partnerships show-up %", Math.round(c["College Partnerships"].rates.confirmedToAttended! * 1000) / 10, 91.7);

  const pre = computeMetrics(s, "2025-03-10");
  eq("snapshot 10 Mar: phase", pre.phase, "pre_event");
  eq("snapshot 10 Mar: target plan", pre.target_version, "Attendee launch plan");
  eq("snapshot 10 Mar: no attendance leaks", pre.totals.unique_verified_visitors, 0);
  eq("snapshot 10 Mar: registrations", pre.totals.registered_people, 1374);
  eq("snapshot 15 Feb: Creators STOP", computeMetrics(s, "2025-02-15").campaigns.find((x) => x.campaign_id === "C03")!.verdict, "STOP");

  const sim = simulateReallocation(m, [{ from: "C03", to: "C04", amount: 21875 }, { from: "C03", to: "C05", amount: 21875 }], 0.7);
  eq("simulator: reallocating flagged creator spend", sim.net_change, 262);
  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
