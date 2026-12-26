// Set a new password for an admin account: node scripts/reset-password.mjs
// Asks for the password on screen (hidden), stores only its hash, and signs out old sessions.
// Add --test to use the local test database instead of the live one.
import { spawnSync } from "node:child_process";
import bcrypt from "bcryptjs";

const test = process.argv.includes("--test");
const psql = test
  ? "docker exec -i scaleup-admin-devdb psql -U postgres scaleup_dev -v ON_ERROR_STOP=1 -At"
  : `docker exec -i postgres psql "$(docker exec scaleup-admin printenv DATABASE_URL)" -v ON_ERROR_STOP=1 -At`;
function run(sql) {
  const r = spawnSync("wsl.exe", ["-d", "ubuntu", "--", "bash"], { input: `${psql} <<'SQL'\n${sql}\nSQL\n`, encoding: "utf8" });
  if (r.status !== 0) {
    console.error("Database error:", r.stderr || r.error?.message);
    process.exit(1);
  }
  return r.stdout.trim();
}

function ask(question, hidden) {
  return new Promise((done) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let text = "";
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === "\u0003") process.exit(1);
        if (c === "\r" || c === "\n") {
          stdin.off("data", onData);
          stdin.pause();
          stdout.write("\n");
          return done(text);
        }
        if (c === "\b" || c === "\u007f") {
          if (text) stdout.write("\b \b");
          text = text.slice(0, -1);
        } else {
          text += c;
          stdout.write(hidden ? "*" : c);
        }
      }
    };
    stdin.on("data", onData);
  });
}

const users = run("select id, email, role from users order by id;").split("\n").filter(Boolean).map((l) => l.split("|"));
if (!users.length) {
  console.error("No accounts found.");
  process.exit(1);
}
users.forEach(([, email, role], i) => console.log(`${i + 1}. ${email} (${role})`));
const user = users.length === 1 ? users[0] : users[Number(await ask("Which number? ")) - 1];
if (!user) {
  console.error("No such number. Nothing changed.");
  process.exit(1);
}
const password = await ask(`New password for ${user[1]} (at least 10 characters): `, true);
if (password.length < 10) {
  console.error("Too short. Nothing changed.");
  process.exit(1);
}
if ((await ask("Same password again: ", true)) !== password) {
  console.error("The two did not match. Nothing changed.");
  process.exit(1);
}
const hash = await bcrypt.hash(password, 12);
const n = run(`update users set password_hash = '${hash}', session_version = session_version + 1 where id = ${Number(user[0])} returning id;`);
console.log(n.startsWith(user[0]) ? "Done. Sign in with this email and the new password." : "Nothing changed.");
process.exit(0);
