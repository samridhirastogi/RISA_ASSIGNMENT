import { handler, ok } from "@/lib/api";
import { deleteTask, updateTask } from "@/lib/mutations";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const b = await req.json();
  return ok(await updateTask(Number(id), b, b.actor ?? "user"));
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return ok(await deleteTask(Number(id), "user"));
});

export const maxDuration = 60;
