import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requireAccess } from "@/lib/auth";
import { EVENT_LABELS, duration, getVisitor, place } from "@/lib/visitors";
import { cn } from "@/lib/utils";
import { nameVisitor, setVisitorMine } from "@/app/actions/visitors";
import { Button, Card, Label, inputClass } from "@/components/ui";

export const metadata = { title: "Visitor" };

const when = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", ...opts });

export default async function VisitorPage({ params }: PageProps<"/visitors/[id]">) {
  const user = await requireAccess("visitors");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) notFound();
  const row = await getVisitor(user.workspaceId, id);
  if (!row) notFound();
  const { v, lead } = row;
  const E = schema.siteEvents;
  const events = await db.select().from(E).where(and(eq(E.workspaceId, user.workspaceId), eq(E.visitorId, id))).orderBy(desc(E.createdAt), desc(E.id)).limit(300);

  // One block per visit (browser session), newest first; inside it, first step on top.
  const visits: (typeof events)[] = [];
  for (const e of events) {
    const cur = visits.at(-1);
    if (cur && cur[0].session === e.session) cur.push(e);
    else visits.push([e]);
  }
  visits.forEach((x) => x.reverse());

  const facts = [
    ["IP address", v.ip ?? "Deleted after 90 days"],
    ["Place", place(v.country, v.city)],
    ["Device", [v.device, v.os, v.browser].filter(Boolean).join(", ")],
    ["First came from", v.source],
    ["First visit", when(v.firstSeen, { dateStyle: "medium", timeStyle: "short" })],
    ["Last seen", when(v.lastSeen, { dateStyle: "medium", timeStyle: "short" })]
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href="/visitors" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Visitors</Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">{v.label ?? lead ?? `Visitor ${v.id}`}</h1>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card className="space-y-5 p-5">
          <dl className="space-y-3 text-sm">
            {facts.map(([k, x]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="break-words">{x}</dd></div>)}
          </dl>
          <form action={nameVisitor.bind(null, v.id)}>
            <label><Label>Your name for this person</Label><input name="label" defaultValue={v.label ?? ""} maxLength={60} className={inputClass} /></label>
            <Button size="sm" variant="secondary" className="mt-2">Save name</Button>
          </form>
          <form action={setVisitorMine.bind(null, v.id, !v.mine)} className="border-t border-line pt-4">
            <Button size="sm" variant="secondary">{v.mine ? "Count this visitor again" : "This is me, don't count"}</Button>
          </form>
        </Card>
        <div className="space-y-4">
          {visits.map((steps) => (
            <Card key={steps[0].id} className="p-5">
              <h2 className="text-sm font-medium">{when(steps[0].createdAt, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</h2>
              <ol className="mt-4 space-y-3">
                {steps.map((e) => (
                  <li key={e.id} className="flex items-baseline gap-4 text-sm">
                    <span className="w-16 shrink-0 text-xs tabular-nums text-muted">{when(e.createdAt, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("break-words", e.type !== "view" && "font-medium text-success")}>{e.type === "view" ? e.path : (EVENT_LABELS[e.type] ?? e.type)}</span>
                      {e.label && <span className="text-muted"> ({e.label})</span>}
                    </span>
                    {e.type === "view" && e.seconds !== null && <span className="shrink-0 text-xs text-muted">{duration(e.seconds)}, saw {e.scroll}%</span>}
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
