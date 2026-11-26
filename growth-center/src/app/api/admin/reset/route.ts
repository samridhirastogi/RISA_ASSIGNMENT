import { handler, ok } from "@/lib/api";
import { resetDatabase } from "@/lib/db";

export const maxDuration = 60;

/** Reload the original provided dataset (useful before a demo or after testing data changes). */
export const POST = handler(async () => {
  await resetDatabase();
  return ok({ status: "reset" });
});
