import { NextResponse } from "next/server";
import { bumpDataVersion, getDb, logActivity, Tx } from "./db";

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export function handler<A extends any[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e: any) {
      console.error(e);
      return bad(String(e?.message ?? e), e?.status ?? 500);
    }
  };
}

/** Run a write in a transaction, log it, and (optionally) invalidate the analytics snapshot. */
export async function mutate<T>(
  actor: string, action: string, entity: string, entityId: string | number, detail: unknown,
  fn: (tx: Tx) => Promise<T>, affectsMetrics = true,
) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const out = await fn(tx);
    await logActivity(tx, actor, action, entity, entityId, detail);
    if (affectsMetrics) await bumpDataVersion(tx);
    return out;
  });
}

export const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
