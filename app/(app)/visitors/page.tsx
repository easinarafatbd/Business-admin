import Link from "next/link";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { Eye } from "lucide-react";
import { db, schema } from "@/db";
import { requireAccess } from "@/lib/auth";
import { EVENT_LABELS, KEY_EVENTS, dhakaDay, duration, leadOfVisitor, place } from "@/lib/visitors";
import { cn, nf, timeAgo } from "@/lib/utils";
import { Card } from "@/components/ui";
import { Columns, Ranked } from "@/components/visitors/columns";

export const metadata = { title: "Visitors" };

const RANGES = [["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;

export default async function VisitorsPage({ searchParams }: PageProps<"/visitors">) {
  const user = await requireAccess("visitors");
  const sp = await searchParams;
  const range = RANGES.find(([k]) => k === sp.days)?.[0] ?? "7";
  const days = Number(range);
  const since = dhakaDay(days - 1);
  const V = schema.siteVisitors;
  const E = schema.siteEvents;
  const L = schema.leads;
  const counted = and(eq(E.workspaceId, user.workspaceId), gte(E.createdAt, since), eq(V.mine, false));
  const views = and(counted, eq(E.type, "view"));
  const people = sql<number>`count(distinct ${E.visitorId})::int`;
  // Today is shown by the hour, longer ranges by the day.
  const slot = days === 1 ? sql<string>`to_char(${E.createdAt} at time zone 'Asia/Dhaka', 'HH24')` : sql<string>`to_char(${E.createdAt} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`;

  const [[total], bySlot, pages, sources, devices, actions, tool, asked, recent] = await Promise.all([
    db
      .select({
        people,
        views: sql<number>`count(*)::int`,
        fresh: sql<number>`count(distinct ${E.visitorId}) filter (where ${V.firstSeen} >= ${since.toISOString()}::timestamptz)::int`,
        time: sql<number>`coalesce(sum(${E.seconds}), 0)::int`
      })
      .from(E).innerJoin(V, eq(V.id, E.visitorId)).where(views),
    db.select({ slot, n: people }).from(E).innerJoin(V, eq(V.id, E.visitorId)).where(views).groupBy(sql`1`),
    db.select({ name: E.path, n: people, time: sql<number>`coalesce(avg(${E.seconds}), 0)::int` }).from(E).innerJoin(V, eq(V.id, E.visitorId)).where(views).groupBy(E.path).orderBy(desc(people)).limit(8),
    db.select({ name: V.source, n: people }).from(E).innerJoin(V, eq(V.id, E.visitorId)).where(views).groupBy(V.source).orderBy(desc(people)).limit(8),
    db.select({ name: sql<string>`coalesce(${V.device}, 'Other')`, n: people }).from(E).innerJoin(V, eq(V.id, E.visitorId)).where(views).groupBy(V.device).orderBy(desc(people)),
    db.select({ type: E.type, n: people }).from(E).innerJoin(V, eq(V.id, E.visitorId)).where(and(counted, sql`${E.type} <> 'view'`)).groupBy(E.type).orderBy(desc(people)),
    // The profit tool, step by step.
    db
      .select({
        opened: sql<number>`count(distinct ${E.visitorId}) filter (where ${E.type} = 'view' and ${E.path} = '/profit-check')::int`,
        result: sql<number>`count(distinct ${E.visitorId}) filter (where ${E.type} = 'profit-result')::int`,
        shared: sql<number>`count(distinct ${E.visitorId}) filter (where ${E.type} in ('profit-image', 'profit-share'))::int`
      })
      .from(E).innerJoin(V, eq(V.id, E.visitorId)).where(counted),
    db.select({ n: sql<number>`count(*)::int` }).from(L).where(and(eq(L.workspaceId, user.workspaceId), eq(L.source, "website-report"), gte(L.createdAt, since))),
    db
      .select({
        v: V,
        lead: leadOfVisitor,
        views: sql<number>`count(*) filter (where ${E.type} = 'view')::int`,
        time: sql<number>`coalesce(sum(${E.seconds}), 0)::int`,
        did: sql<string[]>`coalesce(array_agg(distinct ${E.type}) filter (where ${inArray(E.type, KEY_EVENTS)}), '{}')`,
        last: sql<string>`(array_agg(${E.path} order by ${E.createdAt} desc))[1]`
      })
      .from(V).innerJoin(E, eq(E.visitorId, V.id))
      .where(and(eq(V.workspaceId, user.workspaceId), gte(E.createdAt, since)))
      .groupBy(V.id).orderBy(desc(V.lastSeen)).limit(100)
  ]);

  const got = new Map(bySlot.map((r) => [r.slot, r.n]));
  const chart =
    days === 1
      ? Array.from({ length: 24 }, (_, h) => {
          const k = String(h).padStart(2, "0");
          return { label: `${k}:00`, value: got.get(k) ?? 0 };
        })
      : Array.from({ length: days }, (_, i) => {
          const d = dhakaDay(days - 1 - i);
          const key = d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
          return { label: d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Dhaka" }), short: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }), value: got.get(key) ?? 0 };
        });
  // eslint-disable-next-line react-hooks/purity -- rendered per request on the server
  const liveAfter = Date.now() - 5 * 60_000;
  const kpis = [
    ["Visitors", nf.format(total.people)],
    ["New visitors", nf.format(total.fresh)],
    ["Pages opened", nf.format(total.views)],
    ["Average time", duration(total.people ? Math.round(total.time / total.people) : 0)]
  ];

  const steps: [string, number, string?][] = [
    ["Opened the tool", tool[0].opened],
    ["Saw their result", tool[0].result],
    ["Took the picture or shared", tool[0].shared],
    ["Asked for a report", asked[0].n, "/leads?source=website-report"]
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Visitors</h1>
          <p className="mt-1 text-sm text-muted">Who opened scaleupweb.xyz, which pages, and what they pressed.</p>
        </div>
        <nav aria-label="Period" className="flex gap-1 rounded-xl border border-line bg-surface p-1">
          {RANGES.map(([k, l]) => (
            <Link key={k} href={`/visitors?days=${k}`} aria-current={k === range ? "page" : undefined} className={cn("rounded-lg px-3 py-1.5 text-sm", k === range ? "bg-accent text-white" : "text-muted hover:text-fg")}>{l}</Link>
          ))}
        </nav>
      </div>

      <Card className="grid grid-cols-2 sm:grid-cols-4">
        {kpis.map(([k, v]) => (
          <div key={k} className="p-5"><div className="text-xs text-muted">{k}</div><div className="mt-1 text-2xl font-semibold tracking-tight">{v}</div></div>
        ))}
      </Card>

      {recent.length === 0 ? (
        <Card className="px-6 py-16 text-center">
          <Eye className="mx-auto h-9 w-9 text-accent" />
          <p className="mt-4 font-medium">No visits in this period</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Visits appear here a moment after someone opens the website.</p>
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <h2 className="mb-5 text-sm font-medium">{days === 1 ? "Visitors by hour" : "Visitors by day"}</h2>
            <Columns rows={chart} unit="visitors" />
          </Card>

          <Card className="grid gap-8 p-5 md:grid-cols-2">
            <Ranked title="Pages" rows={pages.map((p) => ({ ...p, note: duration(p.time) }))} />
            <Ranked title="Where they came from" rows={sources} />
            <Ranked title="What they pressed" rows={actions.map((a) => ({ name: EVENT_LABELS[a.type] ?? a.type, n: a.n }))} empty="Nobody pressed a tracked button yet" />
            <Ranked title="Device" rows={devices} />
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-medium">Profit tool <span className="font-normal text-muted">scaleupweb.xyz/profit-check</span></h2>
            <div className="mt-4 grid grid-cols-2 gap-5 sm:grid-cols-4">
              {steps.map(([k, v, href]) => (
                <div key={k}>
                  <div className="text-2xl font-semibold tracking-tight">{nf.format(v)}</div>
                  <div className="mt-0.5 text-xs text-muted">{href ? <Link href={href} className="text-accent hover:underline">{k}</Link> : k}</div>
                </div>
              ))}
            </div>
          </Card>

          <section>
            <h2 className="mb-3 text-sm font-medium">People{recent.length === 100 && <span className="font-normal text-muted"> (latest 100)</span>}</h2>
            <Card className="divide-y divide-line overflow-hidden">
              {recent.map(({ v, lead, views: n, time, did, last }) => (
                <Link key={v.id} href={`/visitors/${v.id}`} className={cn("flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3.5 transition-colors hover:bg-ink-alt/60", v.mine && "opacity-55")}>
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex items-center gap-2 font-medium">
                      {v.lastSeen.getTime() > liveAfter && <span title="Active in the last 5 minutes" className="h-2 w-2 shrink-0 rounded-full bg-success" />}
                      <span className="truncate">{v.label ?? lead ?? `Visitor ${v.id}`}</span>
                      {v.mine && <span className="text-xs font-normal text-muted">you, not counted</span>}
                    </div>
                    <div className="truncate text-xs text-muted">{place(v.country, v.city)}, {v.device}, {v.browser}</div>
                  </div>
                  <div className="min-w-0 basis-40 text-xs"><div className="truncate">{last}</div><div className="text-muted">from {v.source}</div></div>
                  <div className="flex min-w-0 flex-1 basis-44 flex-wrap gap-1">
                    {did.map((d) => <span key={d} className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] text-success">{EVENT_LABELS[d]}</span>)}
                  </div>
                  <div className="ml-auto text-right text-xs"><div>{n} {n === 1 ? "page" : "pages"}, {duration(time)}</div><div className="text-muted">{timeAgo(v.lastSeen)}</div></div>
                  <span className="w-28 truncate text-right font-mono text-xs text-muted">{v.ip ?? "IP deleted"}</span>
                </Link>
              ))}
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
