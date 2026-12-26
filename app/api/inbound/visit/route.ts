import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { inboundSecretOk, mainWorkspaceId } from "@/lib/inbound";
import { forgetOldIps, readDevice, readSource } from "@/lib/visitors";

/** Page views and clicks from scaleupweb.xyz (its /api/track). */
const who = { visitor: z.string().min(8).max(64), ip: z.string().max(64), country: z.string().max(8), city: z.string().max(80), ua: z.string().max(400) };
const body = z.discriminatedUnion("t", [
  z.object({ t: z.literal("view"), view: z.string().max(64), session: z.string().max(64), path: z.string().max(300), ref: z.string().max(500), query: z.string().max(500), ...who }),
  z.object({ t: z.literal("end"), view: z.string().max(64), seconds: z.number().int().min(0).max(7200), scroll: z.number().int().min(0).max(100), ...who }),
  z.object({ t: z.literal("event"), session: z.string().max(64), path: z.string().max(300), type: z.string().max(30), label: z.string().max(120), ...who })
]);

const V = schema.siteVisitors;
const E = schema.siteEvents;

export async function POST(request: Request) {
  if (!inboundSecretOk(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid visit" }, { status: 400 });
  const d = parsed.data;
  const workspaceId = await mainWorkspaceId();
  if (!workspaceId) return NextResponse.json({ error: "Admin not set up yet" }, { status: 503 });

  const from = d.t === "view" ? readSource(d.ref, d.query) : { source: "Direct", campaign: null };
  const now = new Date();
  const seen = { ip: d.ip || null, country: d.country || null, city: d.city || null, ...readDevice(d.ua), lastSeen: now };
  const [visitor] = await db
    .insert(V)
    .values({ workspaceId, key: d.visitor, source: from.source, ...seen })
    .onConflictDoUpdate({ target: [V.workspaceId, V.key], set: seen })
    .returning({ id: V.id });

  if (d.t === "end") {
    await db
      .update(E)
      .set({ seconds: sql`greatest(coalesce(${E.seconds}, 0), ${d.seconds})`, scroll: sql`greatest(coalesce(${E.scroll}, 0), ${d.scroll})` })
      .where(and(eq(E.viewKey, d.view), eq(E.visitorId, visitor.id)));
  } else {
    await db
      .insert(E)
      .values({
        workspaceId,
        visitorId: visitor.id,
        type: d.t === "view" ? "view" : d.type,
        path: d.path,
        label: d.t === "event" ? d.label || null : null,
        viewKey: d.t === "view" ? d.view : null,
        session: d.session,
        source: d.t === "view" ? from.source : null,
        campaign: from.campaign,
        ip: d.ip || null
      })
      .onConflictDoNothing();
  }
  await forgetOldIps();
  return NextResponse.json({ ok: true });
}
