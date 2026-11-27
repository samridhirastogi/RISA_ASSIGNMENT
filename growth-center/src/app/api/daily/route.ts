import { handler, ok } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createDaily } from "@/lib/mutations";

export const GET = handler(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  const cid = p.get("campaign_id");
  const limit = Math.min(1000, Number(p.get("limit") ?? 500));
  const db = await getDb();
  const rows = await db.query(
    `select d.*, c.campaign_name from daily_marketing d left join campaigns c using (campaign_id)
     where ($1::text is null or d.campaign_id = $1) order by d.activity_date desc, d.campaign_id limit ${limit}`,
    [cid || null],
  );
  return ok(rows);
});

export const POST = handler(async (req: Request) => {
  const b = await req.json();
  return ok(await createDaily(b, b.actor ?? "user"), 201);
});

export const maxDuration = 60;
