import { handler, ok } from "@/lib/api";
import { updateCampaign } from "@/lib/mutations";

export const PATCH = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const b = await req.json();
  return ok(await updateCampaign(id, b, b.actor ?? "user"));
});

export const maxDuration = 60;
