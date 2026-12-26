import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { ExternalLink, MessageCircle, MonitorSmartphone, Phone } from "lucide-react";
import { db, schema } from "@/db";
import { requireAccess } from "@/lib/auth";
import { DEMO_STAGES } from "@/lib/demos";
import { cn, digitsOnly, timeAgo } from "@/lib/utils";
import { Card } from "@/components/ui";
import { StageSelect } from "@/components/overview/stage-select";

export const metadata = { title: "Free demos" };

const safeLink = (s: string) => {
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
};

export default async function DemosPage({ searchParams }: PageProps<"/demos">) {
  const user = await requireAccess("leads");
  const sp = await searchParams;
  const stage = DEMO_STAGES.find((s) => s.status === sp.stage);
  const L = schema.leads;
  const V = schema.siteVisitors;
  const mine = and(eq(L.workspaceId, user.workspaceId), eq(L.source, "website-demo"));
  const [rows, counts] = await Promise.all([
    db
      .select({ l: L, visitor: V.id })
      .from(L)
      .leftJoin(V, and(eq(V.workspaceId, L.workspaceId), eq(V.key, sql`${L.details}->>'visitorId'`)))
      .where(stage ? and(mine, eq(L.status, stage.status)) : mine)
      .orderBy(desc(L.createdAt))
      .limit(300),
    db.select({ status: L.status, n: sql<number>`count(*)::int` }).from(L).where(mine).groupBy(L.status)
  ]);
  const all = counts.reduce((a, c) => a + c.n, 0);
  const tab = (href: string, label: string, n: number, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm", on ? "bg-accent/15 text-fg" : "text-muted hover:bg-surface hover:text-fg")}>
      {label}<span className="text-xs text-muted">{n}</span>
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Free demos</h1>
        <p className="mt-1 text-sm text-muted">Shops that filled in the form on the free demo page.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Demo stage" className="flex flex-wrap gap-1 lg:h-fit lg:flex-col">
          {tab("/demos", "All requests", all, !stage)}
          {DEMO_STAGES.map((s) => tab(`/demos?stage=${s.status}`, s.label, counts.find((c) => c.status === s.status)?.n ?? 0, stage?.status === s.status))}
        </nav>
        {rows.length === 0 ? (
          <Card className="px-6 py-16 text-center">
            <MonitorSmartphone className="mx-auto h-9 w-9 text-accent" />
            <p className="mt-4 font-medium">{all ? "Nothing at this stage" : "No requests yet"}</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">When someone asks for a free demo on the website, their name, number and shop appear here.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {rows.map(({ l, visitor }) => {
              const page = l.pageLink ? safeLink(l.pageLink) : null;
              return (
                <Card key={l.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
                  <div className="min-w-0 flex-1 basis-52">
                    <Link href={`/leads/${l.id}`} className="font-medium hover:text-accent-soft">{l.pageName}</Link>
                    <div className="text-sm text-muted">{[l.details?.name, l.primaryService].filter(Boolean).join(", ")}</div>
                  </div>
                  <div className="flex basis-40 flex-col gap-1 text-sm">
                    {l.phone && <a href={`tel:+${digitsOnly(l.phone)}`} className="inline-flex items-center gap-1.5 hover:text-accent-soft"><Phone className="h-3.5 w-3.5 text-muted" />{l.phone}</a>}
                    {l.phone && <a href={`https://wa.me/${digitsOnly(l.phone)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-accent-soft"><MessageCircle className="h-3.5 w-3.5 text-muted" />WhatsApp</a>}
                    {page && <a href={page} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 hover:text-accent-soft"><ExternalLink className="h-3.5 w-3.5 text-muted" />Their page</a>}
                  </div>
                  <div className="text-xs text-muted">
                    <div>{timeAgo(l.createdAt)}</div>
                    {visitor && <Link href={`/visitors/${visitor}`} className="underline underline-offset-2 hover:text-fg">what they looked at</Link>}
                  </div>
                  <StageSelect key={l.status} leadId={l.id} status={l.status} name={l.pageName ?? ""} />
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
