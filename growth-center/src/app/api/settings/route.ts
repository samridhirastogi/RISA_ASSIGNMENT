import { handler, httpError, mutate, ok } from "@/lib/api";
import { getDb } from "@/lib/db";

const ALLOWED: Record<string, [number, number]> = {
  showup_assumption: [0.05, 1],
  walkin_share_assumption: [0, 0.5],
  diminishing_returns_beta: [0.1, 1],
};

export const GET = handler(async () => {
  const db = await getDb();
  return ok(Object.fromEntries((await db.query(`select key, value from settings`)).map((r) => [r.key, r.value])));
});

export const PATCH = handler(async (req: Request) => {
  const b = await req.json();
  const entries = Object.entries(b).filter(([k]) => k in ALLOWED);
  if (!entries.length) throw httpError("No editable settings provided");
  for (const [k, v] of entries) {
    const n = Number(v), [lo, hi] = ALLOWED[k];
    if (!(n >= lo && n <= hi)) throw httpError(`${k} must be between ${lo} and ${hi}`);
  }
  await mutate("user", "update", "settings", entries.map(([k]) => k).join(","), b, async (tx) => {
    for (const [k, v] of entries)
      await tx.query(`insert into settings (key, value) values ($1,$2) on conflict (key) do update set value=excluded.value`, [k, String(Number(v))]);
  });
  return ok({ updated: Object.fromEntries(entries) });
});

export const maxDuration = 60;
