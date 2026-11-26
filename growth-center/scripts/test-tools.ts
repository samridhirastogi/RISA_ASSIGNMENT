/** Exercises every copilot tool against the live database (no LLM needed). npm run test:tools */
import { runTool } from "../src/lib/copilot/tools";
const ctx: any = { asOf: undefined, proposals: [] };
const show = (o: any) => JSON.stringify(o).slice(0, 260);
(async () => {
  const cases: [string, any][] = [
    ["get_overview", {}],
    ["get_overview", { as_of: "2025-03-10" }],
    ["get_campaign_performance", { campaign_ids: ["C02"] }],
    ["get_trend", { metric: "registrations", granularity: "week", campaign_id: "C05" }],
    ["get_trend", { metric: "verified_visitors", granularity: "day" }],
    ["simulate_budget_reallocation", { moves: [{ from: "C02", to: "C05", amount_inr: 30000 }] }],
    ["list_tasks", { status: "open" }],
    ["query_data", { sql: "select substr(first_admitted_at,1,10) d, count(*) from v_verified_external_visitors group by 1 order by 1" }],
    ["query_data", { sql: "delete from tasks" }],
    ["query_data", { sql: "select 1; drop table tasks" }],
    ["get_campaign_performance", { campaign_ids: ["C99"] }],
    ["propose_task", { title: "Test proposal", priority: "high", campaign_id: "C03" }],
    ["propose_campaign_change", { campaign_id: "C03", status: "paused", reason: "STOP verdict" }],
  ];
  let bad = 0;
  for (const [n, a] of cases) {
    try { console.log("OK   ", n, show(a), "â†’", show(await runTool(n, a, ctx))); }
    catch (e: any) { console.log("ERR  ", n, show(a), "â†’", e.message); if (!/Only SELECT|single statement|Write\/DDL|Unknown campaign/.test(e.message)) bad++; }
  }
  console.log("proposals created:", ctx.proposals.length, bad ? `\n${bad} unexpected errors` : "\nall tools behaved as expected");
  process.exit(bad ? 1 : 0);
})();

