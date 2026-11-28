// Multi-turn copilot test against a running server.  node scripts/chat-test.mjs [baseUrl] [scenarioName]
const BASE = process.argv[2] || "http://localhost:3100";
const only = process.argv[3];

const SCENARIOS = {
  workflow: [
    "Which campaigns are underperforming and where is the bottleneck?",
    "What if we move ₹30,000 from Paid Social to Student Referrals?",
    "Create a task for that.",
  ],
  followup: [
    "How are we tracking against target?",
    "Which campaign had the best show-up rate, and what was it exactly?",
    "And how many of that campaign's confirmed registrants did not show up?",
  ],
  cannot: [
    "What share of attendees came from each college?",
    "What was the gender split of attendees, and which creative performed best?",
    "Did the Creator Partners campaign cause more people to attend, or would they have come anyway?",
  ],
  calc: [
    "What is the blended cost per verified attendee, and how is it calculated?",
    "How many unique external visitors attended on both days?",
    "How many people opted out of nurture emails from Paid Social in March 2025?",
  ],
  snapshot: [
    "As of 10 March 2025, are we on pace to hit the registration goal?",
    "What should we have done at that point?",
  ],
};

async function run(name, qs) {
  const messages = [];
  console.log(`\n================ ${name} ================`);
  for (const q of qs) {
    messages.push({ role: "user", content: q });
    const t0 = Date.now();
    const r = await fetch(`${BASE}/api/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages }) });
    const d = await r.json();
    console.log(`\n>>> ${q}   [${((Date.now() - t0) / 1000).toFixed(1)}s, model ${d.model}]`);
    console.log("TOOLS:", (d.trace || []).map((t) => `${t.tool}${t.ok ? "" : "(ERR: " + t.summary + ")"}`).join(", ") || "none");
    if (d.proposals?.length) console.log("PROPOSALS:", JSON.stringify(d.proposals.map((p) => ({ id: p.id, kind: p.kind, payload: p.payload }))));
    console.log(d.reply);
    messages.push({ role: "assistant", content: d.reply || "" });
  }
}

for (const [n, qs] of Object.entries(SCENARIOS)) if (!only || only === n) await run(n, qs);
