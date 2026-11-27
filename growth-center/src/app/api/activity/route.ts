import { handler, ok } from "@/lib/api";
import { getDb } from "@/lib/db";

export const GET = handler(async (req: Request) => {
  const limit = Math.min(500, Number(new URL(req.url).searchParams.get("limit") ?? 100));
  const db = await getDb();
  return ok(await db.query(`select * from activity_log order by id desc limit ${limit}`));
});

export const maxDuration = 60;
