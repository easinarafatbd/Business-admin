"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAction } from "@/lib/auth";

const V = schema.siteVisitors;

export async function setVisitorMine(id: number, mine: boolean) {
  const user = await requireAction("visitors");
  await db.update(V).set({ mine }).where(and(eq(V.id, id), eq(V.workspaceId, user.workspaceId)));
  revalidatePath("/visitors");
  revalidatePath(`/visitors/${id}`);
}

export async function nameVisitor(id: number, formData: FormData) {
  const user = await requireAction("visitors");
  const label = String(formData.get("label") ?? "").trim().slice(0, 60) || null;
  await db.update(V).set({ label }).where(and(eq(V.id, id), eq(V.workspaceId, user.workspaceId)));
  revalidatePath("/visitors");
  revalidatePath(`/visitors/${id}`);
}
