import { handler, ok } from "@/lib/api";
import { deleteDaily, updateDaily } from "@/lib/mutations";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const b = await req.json();
  return ok(await updateDaily(decodeURIComponent(id), b, b.actor ?? "user"));
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return ok(await deleteDaily(decodeURIComponent(id), "user"));
});

export const maxDuration = 60;
