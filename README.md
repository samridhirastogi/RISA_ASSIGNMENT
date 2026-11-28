# CampusFest Bengaluru — Attendee Growth (RISA Growth APM assignment)

**Author:** Samridhi Rastogi · **Challenge:** A, Attendee Growth · **City:** Bengaluru

| Deliverable | Where |
|---|---|
| 3-slide strategy (PDF) | [`strategy/Samridhi_Rastogi_RISA_Growth_Strategy.pdf`](strategy/Samridhi_Rastogi_RISA_Growth_Strategy.pdf) (source: `strategy/slides.html`) |
| Working product: dashboard, campaign/task manager and AI copilot | [`growth-center/`](growth-center/) · runs locally in 3 commands (see §8); optional Vercel + Supabase deploy steps included |
| Quantitative model behind every slide number | [`strategy/model.py`](strategy/model.py) → `strategy/model_output.json` |
| Tests | `npm run verify` (24 metric checks), `npm run test:tools` (copilot tools), `npm run test:chat` + `npm run test:workflow` (live Gemini answers) |

---

## 1. The answer in one paragraph

The 2025 edition reached **2,050 verified visitors against a 2,200 goal**, spending ₹2.74L. The data shows why. **Paid Social and Creators took 55% of spend but delivered 27% of attendees**: ₹295 per attendee with 59% show-up, against ₹87 and 86% for peer channels (college partners, ambassadors, referrals, community, organic). For the next edition in Bengaluru (1,148 colleges, the most of any district in India) I target **3,250 verified attendees as the base case (+59%) and 5,000 as the stretch**. The plan rests on five ranked bets: double down on peer acquisition and show-up recovery, and fund it by cutting paid prospecting. The Growth Center enforces the same scale/fix/stop thresholds every week. Replaying 2025 through it, it would have flagged Creator Partners as STOP on **15 Feb**. 74% of that campaign's money was spent after that date, and reallocating it models to roughly **+262 attendees, enough to beat the 2,200 goal**.

---

## 2. Research and sources

| Fact | Value | Source |
|---|---|---|
| Colleges in Bengaluru Urban | 1,148, the highest district in India (Jaipur 742, Pune 517, Hyderabad 465) | AISHE 2023-24, via [Deccan Herald](https://www.deccanherald.com/education/karnataka-continues-to-record-highest-college-density-in-india-past-5-years-aishe-report-4067791) and [Free Press Journal](https://www.freepressjournal.in/education/aishe-report-uttar-pradesh-leads-nation-in-college-density-maharashtra-and-karnataka-follow) |
| Karnataka higher-education enrolment | ~29.9 lakh (all HEIs) | AISHE 2023-24, via [Deccan Herald](https://www.deccanherald.com/education/karnataka-continues-to-record-highest-college-density-in-india-past-5-years-aishe-report-4067791) |
| Comparable Bengaluru fest footfall | 4,000–10,000 (Mount Carmel Cul-Ah ~10k; PES Aatmatrisha "9,000+" organiser claim) | [inkl / Deccan Herald](https://www.inkl.com/news/bengaluru-campuses-abuzz-as-college-festivals-return-in-offline-mode-after-2-years), [Internshala listing](https://internshala.com/competitions/aatmatrisha-2026/) |
| All 2025 campaign, funnel and attendance figures | see §4 | Provided RISA Attendee Dataset (synthetic) |

**Why Bengaluru (not Delhi, Mumbai or Pune):** Peer channels are where the evidence says growth comes from, and Bengaluru has the highest college density in India, so peer networks are densest there. It also has a startup/D2C sponsor base that can co-fund prizes and referral rewards (needed for the stretch), and a strong club and competition culture. The trade-off is traffic, so the plan assumes a metro-adjacent venue and staggered entry.

---

## 3. Assumptions (clearly separated from facts)

The deck and code tag every number as **[data]** (from the provided dataset), **[src]** (an external source) or **[asm]** (an assumption).

| Assumption | Value (base / stretch) | Why / how we test it first |
|---|---|---|
| Bengaluru Urban share of Karnataka enrolment | 37% → ~11 lakh students | Bengaluru dominates state college count; refine with AISHE district table |
| Students within ~45 min of a central venue | 25% → ~2.8 lakh | Commute reality; drives the serviceable market |
| 2025 partner colleges / ambassadors | 15 / 40 | **The dataset has no college or ambassador count**, so these convert 2025 regs into per-unit yields (30 regs/college, 13 regs/ambassador) |
| Partner colleges / ambassadors next edition | 30 / 60 (45 / 80) | Capacity of a 4-person team; validated by week-2 regs per ambassador |
| Squad-pass lift on regs per unit | +15% (+25%) | 5 vs 5 college holdout test |
| Referral rate (referral regs ÷ other regs) | 20% (25%), vs 14.3% in 2025 [data] | Pay-on-attendance reward; A/B reward type |
| Show-up lift from WhatsApp rescue | +4 pts (+7) on confirmed; 50% (70%) of waitlist recovered | 10% random holdout. Email had **no** effect in 2025 [data] |
| Competitions | 30 (45) teams × 5, plus 1.0 (1.5) supporters each | Launch 2 categories first |
| Paid retargeting efficiency gain | +20% (+30%) on remaining paid budget | Weekly ₹/confirmed reg vs blended |
| Diminishing returns | attendees ∝ spend^0.7 | Standard concave response; editable in app |
| Overlap haircut | −10% of incremental attendees | Squads, referrals and competitions share friend groups |
| Venue capacity | 4,000 unique visitors per day | Peak day held 69.8% of all visitors in 2025 [data], so ~5,730 unique max |
| Pre-event show-up (dashboard projection) | 75%, editable | Attendance is unknown before the event; it is not taken from the 2025 actuals, to avoid leaking the outcome |

---

## 4. Detailed calculations

### 4.1 Counting rules applied to the dataset (from its Read-me)
- Duplicate source IDs removed: check-ins 20, daily marketing 2, registration history 4.
- Only `person_type = external` counts. 40 admissions by internal/staff/test people are excluded.
- A visitor is a distinct external person with ≥1 check-in that is **admitted AND verified**. 50 denied and 30 pending/unverified events don't count; 20 denied people were later admitted and do count. Manual and scanner records are unioned by person (165 visitors appear only in manual logs).
- Registration status as of date D = the latest history version effective on or before D.
- Snapshots: everything with a timestamp ≤ D 23:59:59 IST. No later outcome leaks into an earlier date (verified by tests).
- Reach, impressions and clicks are anonymous events. They are never summed as people.

### 4.2 2025 baseline by channel [data]
| Campaign | Spend | Identified | Registered | Confirmed | Attended | Show-up | ₹/reg | ₹/attendee |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| College Partnerships | 31,000 | 500 | 450 | 420 | 385 | 91.7% | 69 | **81** |
| Student Referrals | 19,000 | 410 | 350 | 320 | 275 | 85.9% | 54 | **69** |
| Organic Search | 14,000 | 290 | 250 | 225 | 195 | 86.7% | 56 | **72** |
| Community Groups | 16,000 | 250 | 200 | 185 | 165 | 89.2% | 80 | **97** |
| Campus Ambassadors | 42,000 | 600 | 520 | 480 | 390 | 81.3% | 81 | **108** |
| Paid Social | 93,000 | 960 | 680 | 580 | 340 | 58.6% | 137 | **274** |
| Creator Partners | 59,000 | 490 | 350 | 290 | 175 | 60.3% | 169 | **337** |
| **Total (+125 walk-ins)** | **274,000** | **3,500 (+125)** | **2,800** | **2,500** | **1,925 (+125 = 2,050)** | **77.0%** | **98** | **142 (134 incl. walk-ins)** |

Other findings: 575 confirmed no-shows; 88 waitlisted, of whom 0 attended; 700 identified people never registered. Show-up of confirmed registrants was 77.2% if they got a nurture email and 76.9% if not, so email had no effect. 725 visitors (35%) came both days. Peak gate load was 400 admissions per hour.

### 4.3 Next-edition model (`strategy/model.py`)
For each channel: **attendees = registrations × that channel's 2025 confirm rate × its 2025 show-up rate**, with scale changes driven by the structural levers in §3.

| | 2025 | Floor | **Base** | Stretch |
|---|---:|---:|---:|---:|
| Clicks / touches | 32,070 | 38,128 | **46,774** | 70,776 |
| Identified | 3,500 | 3,913 | **4,840** | 7,230 |
| Registered | 2,800 | 3,261 | **4,034** | 6,067 |
| Confirmed | 2,500 | 2,967 | **3,673** | 5,541 |
| **Verified attendees** | **2,050** | **2,519** | **3,253** | **4,978** |
| Spend | ₹2.74L | ₹3.41L | **₹3.56L** | ₹4.85L |
| ₹ / attendee | 134 | 135 | **110** | 97 |
| Peak-day load (cap 4,000) | 1,430 | 1,757 | **2,269** | 3,472 |

Worked example (Campus Squads, base): colleges 30 × (450/15 = 30 regs) × 1.15 squad lift = **1,035 regs**, × 0.933 confirm × 0.917 show-up = **886 attendees**. Ambassadors: 60 × (520/40 = 13) × 1.15 = **897 regs** × 0.923 × 0.813 = **673**. That's +784 over 2025's 775 in these two channels, or **+705 after the 10% overlap haircut**.

The **floor** case keeps only the mechanical expansion (more colleges and ambassadors) and assumes no squad lift, a 2025-level referral rate, no show-up lift and no retargeting gain.

**Base bridge:** 2,050 + Squads 705 + Show-up 176 + Referral 228 + Competitions 223 − Paid reset 169 + Organic/walk-ins 40 = **3,253**.

---

## 5. Prioritisation framework

**Score = incremental attendees × confidence ÷ cost (₹k)**, then adjusted for dependencies, time-to-signal and overlap. Confidence is 0.8 when 2025 data directly shows the channel works, 0.6–0.7 when the mechanism changes, and 0.5 for a new format.

| Rank | Bet | Δ attendees (base) | Conf. | Cost | Score | Call |
|---|---|---:|---:|---:|---:|---|
| 1 | Campus Squads | +705 | 0.8 | ₹67k | 8.4 | Double down |
| 2 | Show-up rescue (WhatsApp) | +176 | 0.6 | ₹15k | 7.0 | Double down |
| 3 | Pay-on-attendance referrals | +228 | 0.7 | ₹40k | 4.0 | Invest; depends on Squads volume, so it goes live in week 3 |
| 4 | Inter-college competitions | +223 | 0.5 | ₹45k | 2.5 | Test 2 categories, then scale |
| 5 | Paid reset (retargeting only, creators pay-per-attendee) | −169 | — | frees ₹87k | enabler | Deprioritise; each attendee given up costs ₹515 at the margin |

**Rejected:**
- A celebrity headliner as the marketing lever: ₹10L+, outside the marketing budget, and its effect can't be attributed.
- Mega-influencers: creators cost ₹337 per attendee with 60% show-up.
- OOH and radio: unmeasurable.
- Blanket discounts: they attract low-intent sign-ups who don't show.
- Targeting young professionals: off-core for a college fest.

---

## 6. The product: Growth Center

### 6.1 What it does (mapped to the brief)
| Brief | Implementation |
|---|---|
| **Measure** | Overview: KPIs vs the target plan in effect (versioned), full funnel with step conversions, cumulative registrations vs target pace, weekly spend, projection to event day. Campaigns: 12 KPIs per campaign with sorting and totals. |
| **Diagnose** | Verdict per campaign with reasons. Bottleneck stage = the stage furthest below the blended rate. Heatmap of every stage vs blended. 14-day momentum. Leakage (identified but not registered, cancelled, waitlisted, no-shows). |
| **Decide** | Rule engine (Scale ≤0.8× blended cost, Fix ≥1.3× or a bottleneck, Stop ≥2×, Too early under ₹5k and 25 regs). Budget reallocation simulator (diminishing returns). Editable assumptions. |
| **Manage execution** | Create, edit and delete campaigns (status, budget, owner). Tasks with owner, due date, priority and status, overdue against the campaign clock, filters, and source badges (AI / insight / manual). One-click "create task from this insight". Full activity log. |
| **Data changes update analytics** | Edit or add/delete daily spend rows, add target versions, edit assumptions. Every write bumps a data version and all metrics, verdicts, projections and copilot answers recompute. "Reset to original dataset" button. |
| **Campaign clock** | View the dashboard as of any date from 15 Jan to 20 Apr with no future leakage. Before the event, the efficiency metric switches to cost per *confirmed registration* and projections appear. |
| **AI copilot** | See §6.2. |

### 6.2 AI Growth Analyst & Copilot: design
- **Grounded through tools, not prompt stuffing.** Gemini gets function-calling tools that run on the **current database** through the same metrics engine as the dashboard: `get_overview`, `get_campaign_performance`, `get_trend`, `simulate_budget_reallocation`, `list_tasks`, plus `query_data` for unfamiliar questions. That last one is a **read-only** SQL tool on clean views. It is guarded by allowing SELECT only, a single statement, a READ ONLY transaction, a 5-second timeout and 200 rows.
- **Reliable calculations.** Numbers come pre-computed from tools, and the prompt asks the model to show formulas with their inputs.
- **Evidence vs assumption.** The system prompt requires both to be labelled. Projections and simulator outputs come back tagged as assumption-based.
- **Honest uncertainty.** The model is told what the data does *not* contain (demographics, colleges, location, ticket price, revenue, NPS, sponsor money, creative-level data, causal incrementality). It must say so, name the data needed, and offer the closest answerable question.
- **Execution with confirmation.** `propose_task`, `propose_campaign_change` and `propose_task_update` only write a *pending action*. The chat shows a Confirm/Reject card (task fields are editable). Only `POST /api/actions/:id` with `confirm` changes data, it is logged as "user (via AI copilot)", and confirming twice is rejected.
- **Follow-ups.** Conversation history is sent each turn (and kept in localStorage). After a confirm or reject, a note is added so the model knows what happened.
- **Transparency.** Every answer has a "Data used" drawer listing each tool call and its arguments.

### 6.3 Demo workflow (try this)
1. Ask: *"Which campaigns are underperforming and where is the bottleneck?"* It should identify Creator Partners as STOP (₹337/attendee, 2.37× blended; confirmed → attended 60% vs 77%) and Paid Social as FIX (CTR 2.1% vs 3.1%).
2. Follow up: *"What if we move ₹30,000 from Paid Social to Student Referrals?"* It runs the simulator and should label the result as a model.
3. Ask: *"Create a task for that."* A proposal card appears. Edit the owner if you like, then click **Confirm**. The task appears in Tasks & Actions with an AI badge, and the activity log records it.
4. Ask something the data can't support: *"What share of attendees came from each college?"* It should say colleges aren't in the data and offer attendance by campaign instead.
5. Change data: on Data & Settings, set a Student Referrals spend row to ₹60,000. Its verdict flips from SCALE to FIX, and asking the copilot again reflects the new numbers.
6. Set the campaign clock to **15 Feb**. Creator Partners is already STOP.

### 6.4 Architecture
```
Next.js 16 (App Router, TypeScript, Tailwind v4, Recharts)
├─ src/lib/db.ts        Postgres via postgres.js (Supabase) OR embedded PGlite (real Postgres in WASM) — same SQL
├─ src/lib/schema.ts    tables + clean views (v_external_people, v_registration_latest_status, v_verified_external_visitors…)
├─ src/lib/metrics.ts   single metrics engine: funnel, rates, costs, verdict rules, projection, simulator
├─ src/lib/copilot/     Gemini agent loop (@google/genai function calling) + tools
├─ src/app/api/*        REST: metrics, campaigns, tasks, daily, targets, settings, simulate, chat, actions, activity, admin/reset
└─ src/app/*            Overview · Campaigns · Diagnose & Decide · Tasks & Actions · Data & Settings (+ copilot panel everywhere)
```
On first request the app creates its tables and seeds them from `data/seed/*.json`. Those files are produced from the original xlsx by `scripts/xlsx_to_seed.py`, raw duplicates included, so the deduplication is done by the app itself.

---

## 7. Testing
- `npm run verify`: 24 assertions on a fresh or reset database, matching figures computed independently with pandas (visitors 2,050, walk-ins 125, confirmed 2,500, spend ₹274,000, exclusions, verdicts, the 10 Mar snapshot with zero leaked attendance, the target version switch, and the simulator's +262).
- `npm run test:tools`: calls every copilot tool on live data, and checks that the SQL guard blocks `DELETE` and multi-statement queries and that unknown campaign IDs are rejected.
- Manual: the edit-spend flow (verdict changes), task CRUD, proposal confirm, double-confirm rejected, reset.
- **Live copilot tests (Gemini)** — `npm run test:chat` (14 questions in 5 multi-turn scenarios) and `npm run test:workflow` (insight → task → confirm, then a data change). Results on the original data:
  - Diagnosis: Creator Partners = STOP (₹337/attendee, 2.37× blended, show-up 60.3% vs 77.0%); Paid Social = FIX (CTR 2.1% vs 3.1%).
  - Calculations checked against pandas: 725 visitors on both days; 53 Paid Social opt-outs in March 2025; 35 College Partnerships no-shows (420 − 385); 10 Mar snapshot 1,374 registrations, projected 2,338, 43.2/day needed.
  - Follow-ups resolved correctly ("that campaign" → the one just discussed).
  - Can't-answer: correctly declined college share, gender, creative performance and causal impact, said what data would be needed, and offered the closest answerable view.
  - Execution: "Create a task for that" → one proposal → confirmed → task appears with the AI badge.
  - Changed data: after setting a Student Referrals spend row to ₹60,000, the copilot reported ₹289/attendee, FIX, 1.66× blended ₹174 — identical to the dashboard.
  - Testing fixed real issues: retired model names (gemini-2.x), slow fallback, over-eager proposals, and an ambiguous "show-up rate" definition.

---

## 8. Setup

### Local (no accounts needed except the free Gemini key)
```bash
cd growth-center
npm install
cp .env.example .env.local      # then put your GEMINI_API_KEY in it
npm run dev                     # http://localhost:3000 — first load seeds the embedded DB (~10 s)
```
The embedded database is stored in `~/.campusfest-growth-center/pglite`, outside synced folders like OneDrive, which lock database files.

### Deploy (Vercel + Supabase, free tiers)
1. **Supabase:** create a project (region: Mumbai). Go to **Connect → Transaction pooler** and copy the URI (port 6543), replacing `[YOUR-PASSWORD]`.
2. **GitHub:** push this repository.
3. **Vercel:** choose New Project → import the repo → set **Root Directory** to `growth-center`. Add environment variables `DATABASE_URL` (from step 1) and `GEMINI_API_KEY`, then deploy.
4. Open the URL. The first request creates and seeds the tables in Supabase (~20–40 s), and every later change persists.
Without `DATABASE_URL`, Vercel falls back to an embedded database in `/tmp`. That works for a demo but resets whenever a new server instance starts.

---

## 9. Tools used
| Tool | Plan | Use |
|---|---|---|
| Next.js 16, React 19, Tailwind v4, Recharts, lucide-react, react-markdown | Open source | App and UI |
| PGlite (ElectricSQL), postgres.js | Open source | Embedded Postgres locally, Supabase driver in production |
| Google Gemini API via `@google/genai` | Free tier (AI Studio) | Copilot LLM with function calling |
| Supabase, Vercel | Free tiers | Database and hosting |
| Python, pandas, openpyxl | Open source | Independent data checks and the strategy model |
| Microsoft Edge (headless) | — | Rendering the slides to PDF |

**Reused vs written:** the project was scaffolded with `create-next-app`. Everything else (metrics engine, rules, simulator, copilot tools and prompt, UI) was written for this assignment. The chart palette follows a validated colour-blind-safe categorical order.

---

## 10. Known limitations
- **Attribution is association, not causation.** Campaign IDs record the source relationship. Incrementality needs the holdouts described in Slide 3.
- **The dataset has no college, demographic, location or price fields**, so college-level targeting is planned but can't be measured from this data. The copilot says so when asked.
- **Planned campaign budgets are simulated** (not in the source data), and they're editable. The overall budget and goals come from the dataset's target versions.
- **Simulator** assumes a concave spend response (β=0.7) calibrated on one edition, so it is directional only.
- **Pre-event projections** use a linear 14-day run rate and an editable 75% show-up assumption.
- **No authentication or roles.** Anyone with the link can edit, which is fine for a demo but not for production.
- **The LLM is non-deterministic.** Tool grounding, temperature 0.2 and an explicit prompt reduce errors but don't eliminate them. Gemini's free tier limits requests per minute: rapid-fire questions can hit a 429, which the app explains with a "wait a minute" message. Overloaded models are skipped automatically (gemini-3.8-flash → 3.1-flash-lite → 3.7/3.6/3.5-flash); typical answers take 4–12 s.
- The next-edition plan is a forecast built on a single synthetic edition. The first two weeks of tests are designed to replace the assumptions in §3 with real numbers.
