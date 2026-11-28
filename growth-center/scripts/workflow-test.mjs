// End-to-end insight → action test, plus the "changed data" test. node scripts/workflow-test.mjs [baseUrl]
const B = process.argv[2] || "http://localhost:3100";
const j = async (path, body, method = body ? "POST" : "GET") =>
  (await fetch(B + path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).json();
const pause = (s) => new Promise((r) => setTimeout(r, s * 1000)); // respect free-tier rate limits
const messages = [];
async function ask(q) {
  messages.push({ role: "user", content: q });
  const t0 = Date.now();
  const d = await j("/api/chat", { messages });
  console.log(`\n>>> ${q}   [${((Date.now() - t0) / 1000).toFixed(1)}s, ${d.model}]  tools: ${(d.trace || []).map((t) => t.tool).join(", ")}`);
  console.log(d.reply);
  messages.push({ role: "assistant", content: d.reply || "" });
  return d;
}

await j("/api/admin/reset", {});
await ask("Which campaign should we stop, and why?");
await pause(8);
const d = await ask("Create a task for that.");
const p = (d.proposals || [])[0];
console.log("\nPROPOSALS:", (d.proposals || []).length, p ? JSON.stringify(p.payload) : "");
if (p) {
  const r = await j(`/api/actions/${p.id}`, { decision: "confirm" });
  console.log("CONFIRM →", r.status, "task id", r.result?.id, "source", r.result?.source);
  const tasks = await j("/api/tasks");
  console.log("Task visible in tracker:", tasks.some((t) => t.id === r.result?.id && t.source === "ai_copilot"));
}

// changed-data test: make Student Referrals expensive, then ask again
const row = (await j("/api/daily?campaign_id=C05&limit=1"))[0];
await j(`/api/daily/${encodeURIComponent(row.activity_id)}`, { marketing_spend_inr: 60000 }, "PATCH");
await pause(8);
messages.length = 0;
await ask("What is Student Referrals' cost per verified attendee and verdict right now?");
await j(`/api/daily/${encodeURIComponent(row.activity_id)}`, { marketing_spend_inr: row.marketing_spend_inr }, "PATCH");
