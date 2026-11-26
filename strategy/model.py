"""
CampusFest 2027 (Bengaluru, next edition) attendee-growth model.
Every number in the 3-slide deck and README comes from this script.

  python strategy/model.py            -> prints tables + writes strategy/model_output.json

Inputs are labelled:
  [DATA]  computed from the provided 2025 Attendee Dataset (deduplicated, external people only, verified admissions)
  [SRC]   external source (see README "Sources")
  [ASM]   assumption — the thing we test first
"""
import json, pathlib
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[1]
XLSX = ROOT / "growth-center" / "data" / "source" / "Attendee Dataset.xlsx"

# ----------------------------------------------------------------------------- 1. 2025 benchmarks [DATA]
x = pd.ExcelFile(XLSX)
S = {s: x.parse(s) for s in x.sheet_names}
dm = S["Daily Marketing"].drop_duplicates("activity_id")
p = S["People"].drop_duplicates("person_id")
ext = set(p[p.person_type == "external"].person_id)
r = S["Registrations"].drop_duplicates("registration_id"); r = r[r.person_id.isin(ext)]
h = S["Registration History"].drop_duplicates("history_id").sort_values(["effective_at", "history_id"])
last = h.groupby("registration_id").tail(1).set_index("registration_id").status
k = S["Check-ins"].drop_duplicates("event_id")
vis = k[(k.result == "admitted") & (k.verification == "verified") & k.person_id.isin(ext)]
visitors = set(vis.person_id)
walkins = vis[vis.registration_id.isna()].person_id.nunique()
r = r.assign(st=r.registration_id.map(last), att=r.person_id.isin(visitors))

bench = {}
for cname, g in r.groupby("campaign_name"):
    spend = int(dm[dm.campaign_name == cname].marketing_spend_inr.sum())
    clicks = int(dm[dm.campaign_name == cname].clicks.sum())
    ident = int(p[(p.person_type == "external") & (p.first_campaign_name == cname)].shape[0])
    reg = g.person_id.nunique(); conf = int((g.st == "confirmed").sum()); att = int(g.att.sum())
    bench[cname] = dict(spend=spend, clicks=clicks, identified=ident, reg=reg, conf=conf, att=att,
                        confirm_rate=conf / reg, showup=att / conf, reg_to_att=att / reg,
                        cpa=spend / att, cpr=spend / reg)
tot = {kk: sum(b[kk] for b in bench.values()) for kk in ["spend", "clicks", "identified", "reg", "conf", "att"]}
total_visitors_2025 = len(visitors)
both_days = vis.groupby("person_id").occurred_at.apply(lambda s: s.dt.date.nunique()).eq(2).sum()
day_unique_share = vis.groupby(vis.occurred_at.dt.date).person_id.nunique().max() / total_visitors_2025

# nurture email lift on show-up (confirmed registrants)
I = S["Interest and Engagement"]
emailed = set(I[I.event_type == "nurture_email_sent"].person_id)
c = r[r.st == "confirmed"]
showup_emailed = c[c.person_id.isin(emailed)].att.mean()
showup_not_emailed = c[~c.person_id.isin(emailed)].att.mean()

B = bench
peer = ["Campus Ambassadors", "College Partnerships", "Student Referrals", "Organic Search", "Community Groups"]
paid = ["Paid Social", "Creator Partners"]
evidence = {
    "visitors_2025": total_visitors_2025, "walkins_2025": int(walkins), "goal_2025": 2200,
    "spend_2025": tot["spend"], "budget_2025": 300000,
    "blended_cpa_2025": tot["spend"] / tot["att"],
    "peer_cpa": sum(B[c]["spend"] for c in peer) / sum(B[c]["att"] for c in peer),
    "paid_cpa": sum(B[c]["spend"] for c in paid) / sum(B[c]["att"] for c in paid),
    "peer_showup": sum(B[c]["att"] for c in peer) / sum(B[c]["conf"] for c in peer),
    "paid_showup": sum(B[c]["att"] for c in paid) / sum(B[c]["conf"] for c in paid),
    "paid_share_spend": sum(B[c]["spend"] for c in paid) / tot["spend"],
    "paid_share_att": sum(B[c]["att"] for c in paid) / tot["att"],
    "no_shows": tot["conf"] - tot["att"], "cancelled": int((r.st == "cancelled").sum()), "waitlisted": int((r.st == "waitlisted").sum()),
    "identified_not_registered": tot["identified"] - tot["reg"],
    "showup_emailed": showup_emailed, "showup_not_emailed": showup_not_emailed,
    "both_days_share": both_days / total_visitors_2025, "peak_day_unique_share": day_unique_share,
    "peak_hour_checkins": int(k[k.result == "admitted"].occurred_at.dt.floor("h").value_counts().max()),
    "referral_rate": B["Student Referrals"]["reg"] / (tot["reg"] - B["Student Referrals"]["reg"]),
}

# ----------------------------------------------------------------------------- 2. Market sizing (Bengaluru)
market = {
    "colleges_bengaluru_urban": 1148,          # [SRC] AISHE 2023-24 (highest district in India)
    "karnataka_enrolment": 2_990_000,          # [SRC] AISHE 2023-24 est. total HE enrolment, Karnataka
    "bengaluru_share": 0.37,                   # [ASM] share of state enrolment in Bengaluru Urban
    "serviceable_share": 0.25,                 # [ASM] students within ~45-min commute of a central venue
}
market["students_bengaluru"] = market["karnataka_enrolment"] * market["bengaluru_share"]
market["serviceable_students"] = market["students_bengaluru"] * market["serviceable_share"]

# ----------------------------------------------------------------------------- 3. Next-edition (2027) plan
# Each bet: incremental registrations per channel, converted with that channel's 2025 confirm x show-up rate.
# Scenario parameters: (base, stretch)
A = {
    # Bet 1 — Campus Squads (college partnerships + ambassador network + group passes)
    "colleges_2025": 15,            # [ASM] dataset has no college count; 450 regs / 15 = 30 regs per partner college
    "colleges_next": (30, 45),      # [ASM] of ~150 eligible colleges near venue (1,148 in Bengaluru Urban)
    "ambassadors_2025": 40,         # [ASM] 520 regs / 40 = 13 per ambassador
    "ambassadors_next": (60, 80),
    "squad_uplift": (0.15, 0.25),   # [ASM] group-pass lift in regs per ambassador/college (test in week 1-2)
    "cost_per_college": 31000 / 15, "cost_per_ambassador": 42000 / 40, "squad_rewards": (15000, 25000),
    # Bet 2 — Pay-on-attendance referral loop
    "referral_rate_next": (0.20, 0.25),  # [ASM] referral regs / non-referral regs (2025 [DATA] = 14.3%)
    "referral_reward_inr": 75,           # [ASM] F&B credit paid only when the friend is a verified visitor
    # Bet 3 — Show-up rescue (WhatsApp reminders, 72h reconfirm, waitlist auto-release, QR pass)
    "showup_lift_pts": (0.04, 0.07),     # [ASM] on all confirmed registrants (2025 [DATA] 77.0%)
    "waitlist_release": (0.5, 0.7),      # [ASM] share of waitlisted converted to confirmed (2025: 0 of 88 attended)
    "showup_budget": (15000, 20000),
    # Bet 4 — Inter-college competitions as community anchors
    "teams": (30, 45), "members_per_team": 5, "supporters_per_member": (1.0, 1.5),  # [ASM]
    "competition_budget": (45000, 60000),  # prize pool + ops; target 50% sponsor-funded
    # Bet 5 — Paid media reset (retargeting only + creator pay-per-attendee)
    "paid_social_budget": (45000, 55000), "creator_budget": (20000, 25000),
    "retarget_efficiency_gain": (0.20, 0.30),  # [ASM] warm audiences (700 identified-not-registered, site visitors)
    "beta": 0.7,                                 # [ASM] diminishing returns: attendees ∝ spend^β
    # Other
    "organic_growth": (0.10, 0.20),  # [ASM] SEO/FAQ page + bigger city
    "walkin_growth": (0.20, 0.40),
    "venue_day_capacity": 4000,      # [ASM] per-day unique capacity of the booked venue
}

FLOOR = {"squad_uplift": 0.0, "referral_rate_next": 0.143, "showup_lift_pts": 0.0, "waitlist_release": 0.0,
         "retarget_efficiency_gain": 0.0, "organic_growth": 0.0, "walkin_growth": 0.0, "teams": 20, "supporters_per_member": 0.5}

def scenario(i, over=None):
    over = over or {}
    s = lambda key: over[key] if key in over else (A[key][i] if isinstance(A[key], tuple) else A[key])
    rows = {}
    rate = lambda c: B[c]["confirm_rate"] * B[c]["showup"]
    # Bet 1
    col_regs = s("colleges_next") * (B["College Partnerships"]["reg"] / A["colleges_2025"]) * (1 + s("squad_uplift"))
    amb_regs = s("ambassadors_next") * (B["Campus Ambassadors"]["reg"] / A["ambassadors_2025"]) * (1 + s("squad_uplift"))
    rows["College Partnerships"] = dict(reg=col_regs, att=col_regs * rate("College Partnerships"),
                                        spend=s("colleges_next") * A["cost_per_college"] + s("squad_rewards") / 2)
    rows["Campus Ambassadors"] = dict(reg=amb_regs, att=amb_regs * rate("Campus Ambassadors"),
                                      spend=s("ambassadors_next") * A["cost_per_ambassador"] + s("squad_rewards") / 2)
    # Bet 4
    comp_regs = s("teams") * A["members_per_team"] * (1 + s("supporters_per_member"))
    rows["Community Groups"] = dict(reg=B["Community Groups"]["reg"] + comp_regs,
                                    att=(B["Community Groups"]["reg"] + comp_regs) * rate("Community Groups"),
                                    spend=B["Community Groups"]["spend"] + s("competition_budget"))
    # Bet 5
    def paid_att(c, budget, gain):
        return B[c]["att"] * (budget / B[c]["spend"]) ** A["beta"] * (1 + gain)
    ps_att = paid_att("Paid Social", s("paid_social_budget"), s("retarget_efficiency_gain"))
    cr_att = paid_att("Creator Partners", s("creator_budget"), 0)
    rows["Paid Social"] = dict(reg=ps_att / rate("Paid Social"), att=ps_att, spend=s("paid_social_budget"))
    rows["Creator Partners"] = dict(reg=cr_att / rate("Creator Partners"), att=cr_att, spend=s("creator_budget"))
    org = B["Organic Search"]["reg"] * (1 + s("organic_growth"))
    rows["Organic Search"] = dict(reg=org, att=org * rate("Organic Search"), spend=B["Organic Search"]["spend"] * 1.2)
    # Bet 2 — referrals scale with every other registrant
    non_ref = sum(v["reg"] for v in rows.values())
    ref_regs = non_ref * s("referral_rate_next")
    ref_att = ref_regs * rate("Student Referrals")
    rows["Student Referrals"] = dict(reg=ref_regs, att=ref_att, spend=B["Student Referrals"]["spend"] + ref_att * A["referral_reward_inr"])
    pre_rescue_att = sum(v["att"] for v in rows.values())
    # Bet 3 — show-up rescue on all confirmed + waitlist release
    confirmed = sum(v["reg"] * B[c]["confirm_rate"] for c, v in rows.items())
    waitlisted = sum(v["reg"] for v in rows.values()) * evidence["waitlisted"] / tot["reg"]
    rescue = confirmed * s("showup_lift_pts") + waitlisted * s("waitlist_release") * (tot["att"] / tot["conf"])
    walk = evidence["walkins_2025"] * (1 + s("walkin_growth"))
    attendees_raw = pre_rescue_att + rescue + walk
    spend = sum(v["spend"] for v in rows.values()) + s("showup_budget")
    # overlap haircut: squads, referrals and competitions draw on the same friend groups
    overlap = 0.10
    incr = attendees_raw - total_visitors_2025
    attendees = total_visitors_2025 + incr * (1 - overlap)
    regs = sum(v["reg"] for v in rows.values())
    identified = sum(v["reg"] / (B[c]["reg"] / B[c]["identified"]) for c, v in rows.items())
    clicks = sum(v["reg"] / (B[c]["reg"] / B[c]["identified"]) / (B[c]["identified"] / B[c]["clicks"]) for c, v in rows.items())
    cap_unique = A["venue_day_capacity"] / evidence["peak_day_unique_share"]
    return dict(rows=rows, identified=identified, clicks=clicks, registrations=regs, confirmed=confirmed, rescue=rescue, walkins=walk,
                attendees_raw=attendees_raw, overlap_haircut=incr * overlap, attendees=attendees,
                spend=spend, cpa=spend / attendees, capacity_unique=cap_unique,
                peak_day_load=attendees * evidence["peak_day_unique_share"])

base, stretch = scenario(0), scenario(1)
floor = scenario(0, FLOOR)

# incremental contribution per bet (base) — attendees vs 2025 for the channels each bet touches
def contrib(sc):
    R = sc["rows"]; hc = 0.9
    return {
        "1 Campus Squads": hc * (R["College Partnerships"]["att"] + R["Campus Ambassadors"]["att"] - B["College Partnerships"]["att"] - B["Campus Ambassadors"]["att"]),
        "2 Referral loop": hc * (R["Student Referrals"]["att"] - B["Student Referrals"]["att"]),
        "3 Show-up rescue": hc * sc["rescue"],
        "4 Competitions": hc * (R["Community Groups"]["att"] - B["Community Groups"]["att"]),
        "5 Paid reset": hc * (R["Paid Social"]["att"] + R["Creator Partners"]["att"] - B["Paid Social"]["att"] - B["Creator Partners"]["att"]),
        "Organic + walk-ins": hc * (R["Organic Search"]["att"] - B["Organic Search"]["att"] + sc["walkins"] - evidence["walkins_2025"]),
    }
def bet_spend(sc):
    R = sc["rows"]
    return {
        "1 Campus Squads": R["College Partnerships"]["spend"] + R["Campus Ambassadors"]["spend"] - B["College Partnerships"]["spend"] - B["Campus Ambassadors"]["spend"],
        "2 Referral loop": R["Student Referrals"]["spend"] - B["Student Referrals"]["spend"],
        "3 Show-up rescue": A["showup_budget"][0] if sc is base else A["showup_budget"][1],
        "4 Competitions": R["Community Groups"]["spend"] - B["Community Groups"]["spend"],
        "5 Paid reset": R["Paid Social"]["spend"] + R["Creator Partners"]["spend"] - B["Paid Social"]["spend"] - B["Creator Partners"]["spend"],
    }

out = {"evidence": evidence, "bench": B, "market": market, "assumptions": {k: v for k, v in A.items()},
       "base": {k: v for k, v in base.items() if k != "rows"}, "stretch": {k: v for k, v in stretch.items() if k != "rows"}, "floor": {k: v for k, v in floor.items() if k != "rows"},
       "base_rows": base["rows"], "stretch_rows": stretch["rows"],
       "contrib_base": contrib(base), "contrib_stretch": contrib(stretch),
       "bet_spend_base": bet_spend(base), "bet_spend_stretch": bet_spend(stretch)}
(ROOT / "strategy" / "model_output.json").write_text(json.dumps(out, indent=1, default=float))

if __name__ == "__main__":
    f = lambda v: f"{v:,.0f}"
    print("== 2025 evidence"); [print(f"  {k}: {v:.3f}" if isinstance(v, float) else f"  {k}: {v}") for k, v in evidence.items()]
    print("== channel benchmarks")
    print(pd.DataFrame(B).T[["spend", "reg", "conf", "att", "confirm_rate", "showup", "cpa"]].round(3).to_string())
    print("== market", {k: f(v) for k, v in market.items()})
    for name, sc in [("FLOOR", floor), ("BASE", base), ("STRETCH", stretch)]:
        print(f"== {name}: clicks {f(sc['clicks'])}, identified {f(sc['identified'])}, attendees {f(sc['attendees'])} (raw {f(sc['attendees_raw'])}, overlap -{f(sc['overlap_haircut'])}), regs {f(sc['registrations'])}, "
              f"confirmed {f(sc['confirmed'])}, spend ₹{f(sc['spend'])}, ₹/att {sc['cpa']:.0f}, peak-day load {f(sc['peak_day_load'])} / cap {A['venue_day_capacity']}, unique cap {f(sc['capacity_unique'])}")
        print(pd.DataFrame(sc["rows"]).T.round(0).to_string())
        print("  contributions:", {k: round(v) for k, v in contrib(sc).items()}, "sum", round(sum(contrib(sc).values())))
        print("  bet spend:", {k: round(v) for k, v in bet_spend(sc).items()})
