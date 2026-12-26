import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can } from "@/lib/permissions";
import { taka } from "@/lib/money";
import { type Span, type SpanStats, dhakaDay, dhakaMonth, spanStats } from "@/lib/visitors";
import { cn, nf } from "@/lib/utils";
import { Card } from "@/components/ui";
import { ClientBadge } from "@/components/billing/badges";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
const DAY = 86_400_000;

/** Weekly: rolling 7 days. Monthly: this month so far against the same days last month. */
function spans(view: "week" | "month") {
  const tomorrow = dhakaDay(-1);
  if (view === "week") {
    const list: Span[] = Array.from({ length: 8 }, (_, i) => {
      const to = new Date(tomorrow.getTime() - i * 7 * DAY);
      const from = new Date(to.getTime() - 7 * DAY);
      return { from, to, label: `${day(from)} to ${day(new Date(to.getTime() - DAY))}` };
    });
    return { list, compare: list[1], versus: "the 7 days before" };
  }
  const list: Span[] = Array.from({ length: 6 }, (_, i) => {
    const from = dhakaMonth(i);
    return { from, to: i === 0 ? tomorrow : dhakaMonth(i - 1), label: from.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Dhaka" }) };
  });
  const last = dhakaMonth(1);
  const to = new Date(Math.min(last.getTime() + (tomorrow.getTime() - list[0].from.getTime()), list[0].from.getTime()));
  return { list, compare: { from: last, to, label: "" }, versus: "the same days last month" };
}

type Key = "visitors" | "leads" | "clients" | "billed" | "received";

export async function Progress({ user, view }: { user: { workspaceId: number; role: string; permissions: string[] | null }; view: "week" | "month" }) {
  const { list, compare, versus } = spans(view);
  const stats = await spanStats(user.workspaceId, [...list, compare]);
  const before = stats.pop()!;
  const now = stats[0];
  const num = (n: number) => nf.format(n);
  const cols = (
    [
      ["visitors", "Website visitors", num, "/visitors", can(user, "visitors")],
      ["leads", "Requests from the website", num, "/leads", can(user, "leads")],
      ["clients", "New clients", num, "/clients", can(user, "clients")],
      ["billed", "Invoiced", taka, "/invoices", can(user, "invoices")],
      ["received", "Money received", taka, "/invoices?tab=paid", can(user, "invoices")]
    ] as [Key, string, (n: number) => string, string, boolean][]
  ).filter((c) => c[4]);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Progress</h2>
        <nav aria-label="Progress period" className="flex gap-1 rounded-xl border border-line bg-surface p-1">
          {(["week", "month"] as const).map((k) => (
            <Link key={k} href={k === "week" ? "/" : "/?view=month"} aria-current={view === k ? "page" : undefined} className={cn("rounded-lg px-3 py-1.5 text-sm", view === k ? "bg-accent text-white" : "text-muted hover:text-fg")}>
              {k === "week" ? "Weekly" : "Monthly"}
            </Link>
          ))}
        </nav>
      </div>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5">
          {cols.map(([k, label, f, href]) => (
            <Link key={k} href={href} className="p-5 transition-colors hover:bg-ink-alt/60">
              <div className="text-xs text-muted">{label}</div>
              <div className="mt-2 text-2xl font-semibold tracking-tight">{f(now[k])}</div>
              <Change now={now[k]} before={before[k]} f={f} />
            </Link>
          ))}
        </div>
        <p className="border-t border-line px-5 py-2.5 text-xs text-muted">{view === "week" ? "Last 7 days" : "This month so far"}, compared with {versus}.</p>
      </Card>
      <Card className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead><tr className="text-left text-xs text-muted"><th className="px-5 py-3 font-medium">{view === "week" ? "Week" : "Month"}</th>{cols.map(([k, l]) => <th key={k} className="px-4 py-3 text-right font-medium">{l}</th>)}</tr></thead>
          <tbody>
            {stats.map((s: SpanStats) => (
              <tr key={s.label} className="border-t border-line"><td className="whitespace-nowrap px-5 py-2.5">{s.label}</td>{cols.map(([k, , f]) => <td key={k} className={cn("px-4 py-2.5 text-right tabular-nums", s[k] === 0 && "text-muted")}>{f(s[k])}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

function Change({ now, before, f }: { now: number; before: number; f: (n: number) => string }) {
  const d = now - before;
  if (d === 0) return <div className="mt-1 text-xs text-muted">Same as before</div>;
  return <div className={cn("mt-1 text-xs", d > 0 ? "text-success" : "text-danger")}>{d > 0 ? "▲" : "▼"} {f(Math.abs(d))} {d > 0 ? "more" : "less"}</div>;
}

/** Clients you work for now, with what they still owe. */
export async function RunningClients({ user }: { user: { workspaceId: number; role: string; permissions: string[] | null } }) {
  const K = schema.clients;
  const I = schema.invoices;
  const money = can(user, "invoices");
  const [counts, rows] = await Promise.all([
    db.select({ status: K.status, n: sql<number>`count(*)::int` }).from(K).where(eq(K.workspaceId, user.workspaceId)).groupBy(K.status),
    db
      .select({ id: K.id, name: K.name, status: K.status, due: sql<number>`coalesce(sum(${I.total} - ${I.amountPaid}) filter (where ${I.status} = 'sent'), 0)::int` })
      .from(K).leftJoin(I, eq(I.clientId, K.id))
      .where(and(eq(K.workspaceId, user.workspaceId), eq(K.status, "active")))
      .groupBy(K.id).orderBy(desc(K.updatedAt)).limit(6)
  ]);
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">Running clients</h2>
        <span className="flex gap-4 text-xs text-muted">
          {[["active", "running"], ["paused", "paused"], ["past", "finished"]].map(([s, l]) => <Link key={s} href={`/clients?status=${s}`} className="hover:text-fg"><b className="text-fg">{n(s)}</b> {l}</Link>)}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No running clients. <Link href="/clients/new" className="text-accent-soft underline underline-offset-2">Add one</Link></p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/clients/${r.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent-soft">
                <span className="flex min-w-0 items-center gap-2"><span className="truncate">{r.name}</span><ClientBadge status={r.status} /></span>
                {money && <span className={cn("shrink-0 text-xs", r.due > 0 ? "text-warning" : "text-muted")}>{r.due > 0 ? `${taka(r.due)} due` : "Nothing due"}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
