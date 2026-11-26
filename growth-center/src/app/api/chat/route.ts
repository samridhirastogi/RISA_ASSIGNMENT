import { handler, httpError, ok } from "@/lib/api";
import { runCopilot } from "@/lib/copilot/agent";

export const maxDuration = 60;

export const POST = handler(async (req: Request) => {
  const b = await req.json();
  const history = Array.isArray(b.messages) ? b.messages : [];
  if (!history.length || history[history.length - 1].role !== "user") throw httpError("Last message must be from the user");
  const clean = history
    .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 8000) }));
  try {
    return ok(await runCopilot(clean, b.asOf));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return ok({
      reply: `⚠️ The AI service returned an error, so I can't answer right now. Details: \`${msg.slice(0, 300)}\`. The dashboard numbers are unaffected.`,
      proposals: [], trace: [], model: null, error: true,
    });
  }
});
