import "server-only";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const V = schema.siteVisitors;
const E = schema.siteEvents;
const DAY = 86_400_000;
const DHAKA = 6 * 3600_000;

/** Names for the clicks the website reports. */
export const EVENT_LABELS: Record<string, string> = {
  view: "Opened a page",
  whatsapp: "Pressed WhatsApp",
  call: "Pressed call",
  email: "Pressed email",
  chat: "Opened the AI chat",
  outbound: "Went to another site",
  video: "Played a video",
  "demo-kind": "Chose a shop type",
  "demo-order": "Tried the sample order button",
  "demo-open": "Opened the free demo form",
  "profit-result": "Saw their profit result",
  "profit-image": "Made the result picture",
  "profit-share": "Shared the profit tool",
  "profit-report": "Opened the page report form"
};
/** Clicks that show real interest. */
export const KEY_EVENTS = ["whatsapp", "call", "email", "chat", "demo-open", "profit-result", "profit-report"];

export function readDevice(ua: string) {
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Phone" : "Computer";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /FBAN|FBAV/.test(ua)
    ? "Facebook app"
    : /Instagram/.test(ua)
      ? "Instagram app"
      : /Edg\//.test(ua)
        ? "Edge"
        : /OPR\//.test(ua)
          ? "Opera"
          : /SamsungBrowser/.test(ua)
            ? "Samsung Internet"
            : /Firefox|FxiOS/.test(ua)
              ? "Firefox"
              : /Chrome|CriOS/.test(ua)
                ? "Chrome"
                : /Safari/.test(ua)
                  ? "Safari"
                  : "Other";
  return { device, os, browser };
}

const SITES: [RegExp, string][] = [
  [/(^|\.)(facebook|fb|messenger)\.com$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)google\.[a-z.]+$/, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)(chatgpt|openai)\.com$/, "ChatGPT"],
  [/(^|\.)whatsapp\.com$|^wa\.me$/, "WhatsApp"]
];
const siteName = (host: string) => SITES.find(([re]) => re.test(host))?.[1];

/** A tagged link wins, then Facebook's own mark, then the site they came from. */
export function readSource(ref: string, query: string) {
  const q = new URLSearchParams(query);
  const tag = q.get("utm_source")?.trim().toLowerCase();
  const campaign = q.get("utm_campaign")?.slice(0, 80) || null;
  if (tag) return { source: siteName(`${tag}.com`) ?? tag.slice(0, 40), campaign };
  if (q.has("fbclid")) return { source: "Facebook", campaign };
  let host = "";
  try {
    host = new URL(ref).hostname.replace(/^www\./, "");
  } catch {}
  if (!host || host.endsWith("scaleupweb.xyz") || host === "localhost") return { source: "Direct", campaign };
  return { source: siteName(host) ?? host.slice(0, 60), campaign };
}

let cleaned = 0;
/** Keeps the promise in the website's privacy policy: IP addresses go after 90 days. */
export async function forgetOldIps() {
  if (Date.now() - cleaned < DAY) return;
  cleaned = Date.now();
  const old = new Date(Date.now() - 90 * DAY);
  await db.update(E).set({ ip: null }).where(and(lt(E.createdAt, old), isNotNull(E.ip)));
  await db.update(V).set({ ip: null }).where(and(lt(V.lastSeen, old), isNotNull(V.ip)));
}

/** Midnight in Dhaka, `daysAgo` days back (negative = ahead). */
export function dhakaDay(daysAgo = 0) {
  return new Date(Math.floor((Date.now() + DHAKA) / DAY) * DAY - daysAgo * DAY - DHAKA);
}
/** First of the month in Dhaka, `back` months ago. */
export function dhakaMonth(back = 0) {
  const n = new Date(Date.now() + DHAKA);
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - back, 1) - DHAKA);
}

export function duration(seconds: number | null) {
  const s = seconds ?? 0;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

const region = new Intl.DisplayNames(["en"], { type: "region" });
export function place(country: string | null, city: string | null) {
  let c = "";
  try {
    c = country && /^[A-Z]{2}$/.test(country) && country !== "XX" ? (region.of(country) ?? country) : "";
  } catch {}
  return [city, c].filter(Boolean).join(", ") || "Unknown place";
}

export type Span = { label: string; from: Date; to: Date };
export type SpanStats = Span & { visitors: number; leads: number; clients: number; billed: number; received: number };

/** The same five numbers for every period, one query per number. Money is in poisha. */
export async function spanStats(ws: number, spans: Span[]): Promise<SpanStats[]> {
  const w = sql`(values ${sql.join(
    spans.map((s, i) => sql`(${i}::int, ${s.from.toISOString()}::timestamptz, ${s.to.toISOString()}::timestamptz)`),
    sql`, `
  )}) as w(i, a, b)`;
  const run = async (q: ReturnType<typeof sql>) => {
    const rows = (await db.execute(q)) as unknown as { i: number; n: number | string }[];
    return new Map(rows.map((r) => [r.i, Number(r.n)]));
  };
  const [visitors, leads, clients, billed, received] = await Promise.all([
    run(sql`select w.i, count(distinct e.visitor_id) as n from ${w} join site_events e on e.created_at >= w.a and e.created_at < w.b join site_visitors v on v.id = e.visitor_id where e.workspace_id = ${ws} and e.type = 'view' and not v.mine group by w.i`),
    run(sql`select w.i, count(*) as n from ${w} join leads l on l.created_at >= w.a and l.created_at < w.b where l.workspace_id = ${ws} and l.source like 'website-%' group by w.i`),
    run(sql`select w.i, count(*) as n from ${w} join clients c on c.created_at >= w.a and c.created_at < w.b where c.workspace_id = ${ws} group by w.i`),
    run(sql`select w.i, coalesce(sum(x.total), 0) as n from ${w} join invoices x on x.issue_date >= w.a and x.issue_date < w.b where x.workspace_id = ${ws} and x.status in ('sent', 'paid') group by w.i`),
    run(sql`select w.i, coalesce(sum(p.amount), 0) as n from ${w} join payments p on p.paid_at >= w.a and p.paid_at < w.b where p.workspace_id = ${ws} group by w.i`)
  ]);
  return spans.map((s, i) => ({ ...s, visitors: visitors.get(i) ?? 0, leads: leads.get(i) ?? 0, clients: clients.get(i) ?? 0, billed: billed.get(i) ?? 0, received: received.get(i) ?? 0 }));
}

/** The lead a visitor became, matched by the cookie number saved with the form. */
export const leadOfVisitor = sql<string | null>`(select coalesce(l.details->>'name', l.page_name) from leads l where l.workspace_id = ${V.workspaceId} and l.details->>'visitorId' = ${V.key} order by l.id desc limit 1)`;

export async function getVisitor(ws: number, id: number) {
  const [row] = await db.select({ v: V, lead: leadOfVisitor }).from(V).where(and(eq(V.workspaceId, ws), eq(V.id, id))).limit(1);
  return row;
}
