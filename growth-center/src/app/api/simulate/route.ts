import { handler, ok } from "@/lib/api";
import { loadSnapshot } from "@/lib/data";
import { computeMetrics, simulateReallocation } from "@/lib/metrics";

export const POST = handler(async (req: Request) => {
  const b = await req.json();
  const snap = await loadSnapshot();
  const m = computeMetrics(snap, b.asOf);
  const beta = b.beta ?? parseFloat(snap.settings.diminishing_returns_beta ?? "0.7");
  return ok(simulateReallocation(m, (b.moves ?? []).map((x: any) => ({ from: x.from, to: x.to, amount: Number(x.amount) })), beta));
});

export const maxDuration = 60;
