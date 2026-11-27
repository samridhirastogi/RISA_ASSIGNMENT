import { handler, httpError, mutate, ok } from "@/lib/api";
import { getDb } from "@/lib/db";

export const GET = handler(async () => {
  const db = await getDb();
  return ok(await db.query(`select * from targets order by effective_at`));
});

/** Add a new target version (full-state, effective from a timestamp) — mirrors how the source plans change. */
export const POST = handler(async (req: Request) => {
  const b = await req.json();
  const nums = ["identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"];
  for (const n of nums) if (!(Number(b[n]) >= 0)) throw httpError(`${n} must be a non-negative number`);
  if (!/^\d{4}-\d{2}-\d{2}/.test(b.effective_at ?? "")) throw httpError("effective_at must start with YYYY-MM-DD");
  const eff = b.effective_at.length === 10 ? `${b.effective_at} 00:00:00` : b.effective_at;
  const version = (b.target_version || `Plan edited ${eff}`).trim();
  const row = await mutate("user", "upsert", "targets", version, b, async (tx) =>
    (await tx.query(
      `insert into targets (target_version, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (target_version) do update set effective_at=excluded.effective_at, identified_external_people_goal=excluded.identified_external_people_goal,
         registration_goal=excluded.registration_goal, unique_external_visitors_goal=excluded.unique_external_visitors_goal, marketing_budget_inr=excluded.marketing_budget_inr
       returning *`,
      [version, eff, ...nums.map((n) => Math.round(Number(b[n])))],
    ))[0]);
  return ok(row, 201);
});

export const maxDuration = 60;
