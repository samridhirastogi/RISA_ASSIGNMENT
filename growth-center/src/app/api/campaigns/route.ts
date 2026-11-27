import { handler, ok } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createCampaign } from "@/lib/mutations";

export const GET = handler(async () => {
  const db = await getDb();
  return ok(await db.query(`select * from campaigns order by campaign_id`));
});

export const POST = handler(async (req: Request) => {
  const b = await req.json();
  return ok(await createCampaign(b, b.actor ?? "user"), 201);
});

export const maxDuration = 60;
