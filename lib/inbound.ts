import "server-only";
import { timingSafeEqual } from "node:crypto";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";

/** Requests from the website carry a shared secret (server to server). */
export function inboundSecretOk(request: Request) {
  const expected = process.env.INBOUND_SECRET ?? "";
  const given = request.headers.get("x-inbound-secret");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Website data goes to the main workspace (the first one created). */
export async function mainWorkspaceId() {
  const [ws] = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).orderBy(asc(schema.workspaces.id)).limit(1);
  return ws?.id ?? null;
}
