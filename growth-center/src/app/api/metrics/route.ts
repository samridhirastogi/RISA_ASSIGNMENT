import { handler, ok } from "@/lib/api";
import { loadSnapshot } from "@/lib/data";
import { getDb } from "@/lib/db";
import { computeMetrics } from "@/lib/metrics";

export const GET = handler(async (req: Request) => {
  const asOf = new URL(req.url).searchParams.get("asOf") ?? undefined;
  const snap = await loadSnapshot();
  const m = computeMetrics(snap, asOf);
  const db = await getDb();
  const team = await db.query(`select * from team order by owner_name`);
  return ok({
    ...m, team, settings: snap.settings, data_version: snap.version, db_kind: db.kind,
    ai_configured: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
  });
});

export const maxDuration = 60;
