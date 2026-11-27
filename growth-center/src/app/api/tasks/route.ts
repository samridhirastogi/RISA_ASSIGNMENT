import { handler, ok } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createTask } from "@/lib/mutations";

export const GET = handler(async () => {
  const db = await getDb();
  return ok(await db.query(`select t.*, c.campaign_name from tasks t left join campaigns c using (campaign_id) order by t.id desc`));
});

export const POST = handler(async (req: Request) => {
  const b = await req.json();
  return ok(await createTask(b, b.actor ?? "user", b.source ?? "manual"), 201);
});

export const maxDuration = 60;
