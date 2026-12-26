// Fills the LOCAL test database with made-up data: node --env-file=.env.local scripts/seed-dev.mjs
// Refuses to run on anything but the local test database.
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:55432/scaleup_dev")) throw new Error("Not the local test database, stopping.");
const sql = postgres(url);
let s = 7;
const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(r() * a.length)];
await sql`truncate workspaces restart identity cascade`;
const [ws] = await sql`insert into workspaces (name, slug) values ('ScaleUp Web', 'scaleup-web') returning id`;
await sql`insert into users (workspace_id, email, name, password_hash, role) values (${ws.id}, 'test@scaleup.test', 'Test Owner', ${await bcrypt.hash(process.env.DEV_PASSWORD, 10)}, 'owner')`;
const now = Date.now(), day = 864e5;
const paths = ["/", "/free-demo", "/pricing", "/work", "/services", "/contact"];
for (let i = 0; i < 160; i++) {
  const at = now - Math.floor(r() ** 1.4 * 75 * day) - 3600e3;
  const phone = r() < 0.8, src = pick(["Facebook", "Facebook", "Facebook", "Direct", "Google", "LinkedIn", "Instagram"]), sid = randomUUID();
  const [v] = await sql`insert into site_visitors (workspace_id, key, ip, country, device, os, browser, source, first_seen, last_seen) values (${ws.id}, ${randomUUID()}, ${"203.0.113." + (i % 250)}, ${pick(["BD", "BD", "BD", "BD", "SA", "AE"])}, ${phone ? "Phone" : "Computer"}, ${phone ? "Android" : "Windows"}, ${phone && src === "Facebook" ? "Facebook app" : "Chrome"}, ${src}, ${new Date(at)}, ${new Date(at + 4e5)}) returning id`;
  let t = at;
  for (let k = 0, n = 1 + Math.floor(r() * 4); k < n; k++) {
    const sec = 5 + Math.floor(r() * 90), path = k ? pick(paths) : pick(["/", "/free-demo", "/free-demo"]);
    await sql`insert into site_events (workspace_id, visitor_id, type, path, view_key, session, source, ip, seconds, scroll, created_at) values (${ws.id}, ${v.id}, 'view', ${path}, ${randomUUID()}, ${sid}, ${src}, '203.0.113.1', ${sec}, ${20 + Math.floor(r() * 80)}, ${new Date(t)})`;
    if (r() < 0.22) await sql`insert into site_events (workspace_id, visitor_id, type, path, session, created_at) values (${ws.id}, ${v.id}, ${path === "/free-demo" ? "demo-open" : pick(["whatsapp", "chat"])}, ${path}, ${sid}, ${new Date(t + 3000)})`;
    t += sec * 1000;
  }
}
for (const [i, [name, status]] of [["Sample Fashion", "active"], ["Sample Furniture", "active"], ["Sample Honey", "paused"], ["Sample Gadgets", "past"]].entries()) {
  const at = new Date(now - [3, 12, 40, 70][i] * day), total = [1500000, 4500000, 1500000, 900000][i], paid = [750000, 4500000, 0, 900000][i];
  const [c] = await sql`insert into clients (workspace_id, name, status, phone, created_at) values (${ws.id}, ${name}, ${status}, '01700-000000', ${at}) returning id`;
  const [inv] = await sql`insert into invoices (workspace_id, client_id, number, status, issue_date, subtotal, total, amount_paid, public_token) values (${ws.id}, ${c.id}, ${"INV-000" + (i + 1)}, ${paid >= total ? "paid" : "sent"}, ${at}, ${total}, ${total}, ${paid}, ${randomUUID()}) returning id`;
  await sql`insert into invoice_items ${sql({ invoice_id: inv.id, description: "Website", quantity: 1, unit_price: total, position: 0, amount: total }, ...(await sql`select column_name from information_schema.columns where table_name = 'invoice_items'`).map((x) => x.column_name).filter((x) => ["invoice_id", "description", "quantity", "unit_price", "position", "amount"].includes(x)))}`;
  if (paid) await sql`insert into payments (workspace_id, invoice_id, amount, method, paid_at) values (${ws.id}, ${inv.id}, ${paid}, 'bkash', ${at})`;
}
console.log("seeded");
await sql.end();
