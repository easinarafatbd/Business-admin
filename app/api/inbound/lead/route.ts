import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { inboundSecretOk, mainWorkspaceId } from "@/lib/inbound";

/**
 * Leads from the public website's forms (contact, free audit, free demo, page report).
 * Called server-to-server by scaleup-web over the Docker network, with a shared secret.
 */
const body = z.object({
  form: z.enum(["contact", "audit", "demo", "report"]),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.string().trim().max(160).optional().default(""),
  business: z.string().trim().max(160).optional().default(""),
  website: z.string().trim().max(300).optional().default(""),
  facebook: z.string().trim().max(300).optional().default(""),
  service: z.string().trim().max(120).optional().default(""),
  /** Cookie number, to show what this person looked at before asking. */
  visitor: z.string().max(64).optional().default(""),
  details: z.record(z.string(), z.string().max(4000)).optional().default({})
});

export async function POST(request: Request) {
  if (!inboundSecretOk(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid lead" }, { status: 400 });
  const d = parsed.data;

  const workspaceId = await mainWorkspaceId();
  if (!workspaceId) return NextResponse.json({ error: "Admin not set up yet" }, { status: 503 });

  const source = `website-${d.form}`;
  const [lead] = await db
    .insert(schema.leads)
    .values({
      workspaceId,
      source,
      externalKey: `web:${randomUUID()}`,
      pageName: d.business || d.name,
      phone: d.phone || null,
      whatsapp: d.phone || null,
      email: d.email || null,
      website: d.website || null,
      pageLink: d.facebook || null,
      primaryService: d.service || null,
      priority: "A - Hot",
      inBangladesh: true,
      details: { name: d.name, ...d.details, ...(d.visitor ? { visitorId: d.visitor } : {}) }
    })
    .returning({ id: schema.leads.id });

  await db.insert(schema.leadActivities).values({
    workspaceId,
    leadId: lead.id,
    type: "form",
    body: { contact: "Contact form message from the website", audit: "Free audit request from the website", demo: "Free demo request from the website", report: "Free page report request from the profit tool" }[d.form],
    meta: { name: d.name, ...d.details }
  });

  return NextResponse.json({ ok: true, id: lead.id });
}

/** Lets the website check the connection (no data returned). */
export async function GET(request: Request) {
  return NextResponse.json({ ok: inboundSecretOk(request) });
}

