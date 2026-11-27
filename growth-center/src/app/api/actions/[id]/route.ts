import { handler, httpError, ok } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createTask, updateCampaign, updateTask } from "@/lib/mutations";

/** Confirm or reject a proposal made by the AI copilot. Only here does an AI suggestion touch real data. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { decision, edits } = await req.json();
  const db = await getDb();
  const pa = (await db.query(`select * from pending_actions where id=$1`, [id]))[0];
  if (!pa) throw httpError("Proposal not found", 404);
  if (pa.status !== "pending") throw httpError(`Proposal already ${pa.status}`, 409);
  if (decision === "reject") {
    await db.query(`update pending_actions set status='rejected', resolved_at=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS') where id=$1`, [id]);
    return ok({ status: "rejected" });
  }
  if (decision !== "confirm") throw httpError("decision must be confirm or reject");
  const payload = { ...JSON.parse(pa.payload), ...(edits ?? {}) };
  let result: any;
  if (pa.kind === "create_task") result = await createTask(payload, "user (via AI copilot)", "ai_copilot");
  else if (pa.kind === "update_campaign") result = await updateCampaign(payload.campaign_id, payload.changes, "user (via AI copilot)");
  else if (pa.kind === "update_task") result = await updateTask(payload.task_id, payload.changes, "user (via AI copilot)");
  else throw httpError(`Unknown proposal kind ${pa.kind}`);
  await db.query(
    `update pending_actions set status='confirmed', resolved_at=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS'), result=$2 where id=$1`,
    [id, JSON.stringify(result)],
  );
  return ok({ status: "confirmed", result });
});

export const maxDuration = 60;
