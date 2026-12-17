#!/usr/bin/env node
// Manage facilities and their join codes in the accounts database (run from relay/).
//
//   node scripts/facility.mjs list                    every facility, its code, and how many accounts
//   node scripts/facility.mjs add "Dell Seton Rehab"  make a facility and print its new code
//   node scripts/facility.mjs newcode <facility id>   replace a facility's code (the old one stops working;
//                                                     people who already joined stay in)
//   node scripts/facility.mjs rename <facility id> "New name"
//
// Add --local to work on the `wrangler dev` database instead of the live one.
// Needs `npx wrangler login` with the Cloudflare account that owns the relay.
import { execFileSync } from "node:child_process";
import { randomInt, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // same alphabet as src/api.js (no 0/O, 1/I/L)
const args = process.argv.slice(2).filter((a) => a !== "--local");
const where = process.argv.includes("--local") ? "--local" : "--remote";
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));

const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
const newCode = () => Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join("");
const show = (c) => c.slice(0, 4) + "-" + c.slice(4);

function sql(command) {
  const out = execFileSync(process.execPath, [wrangler, "d1", "execute", "reconnect", where, "--json", "--command", command], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const res = JSON.parse(out.slice(out.indexOf("[")));
  return res[0] && res[0].results ? res[0].results : [];
}

const [cmd, a, b] = args;
if (cmd === "list") {
  const rows = sql(`SELECT f.id, f.name, f.code, f.created_at,
    (SELECT COUNT(*) FROM providers p WHERE p.facility_id = f.id) AS providers,
    (SELECT COUNT(*) FROM patients p WHERE p.facility_id = f.id) AS patients
    FROM facilities f ORDER BY f.name`);
  if (!rows.length) console.log("No facilities yet. Make one with: node scripts/facility.mjs add \"Name\"");
  for (const r of rows) console.log(`${show(r.code)}  ${r.name}  (${r.providers} providers, ${r.patients} patients)  id ${r.id}`);
} else if (cmd === "add" && a) {
  const id = "f_" + randomBytes(6).toString("hex"), code = newCode();
  sql(`INSERT INTO facilities (id, name, code, created_at) VALUES (${q(id)}, ${q(a.trim())}, ${q(code)}, ${q(new Date().toISOString())})`);
  console.log(`Made "${a.trim()}"\n  join code: ${show(code)}\n  id: ${id}`);
} else if (cmd === "newcode" && a) {
  const code = newCode();
  const rows = sql(`UPDATE facilities SET code = ${q(code)} WHERE id = ${q(a)} RETURNING name`);
  if (!rows.length) { console.error("No facility with id " + a + " (see: list)"); process.exit(1); }
  console.log(`New join code for "${rows[0].name}": ${show(code)} (the old code no longer works)`);
} else if (cmd === "rename" && a && b) {
  const rows = sql(`UPDATE facilities SET name = ${q(b.trim())} WHERE id = ${q(a)} RETURNING name`);
  if (!rows.length) { console.error("No facility with id " + a + " (see: list)"); process.exit(1); }
  console.log(`Renamed to "${rows[0].name}"`);
} else {
  console.log("Usage: node scripts/facility.mjs list | add \"Name\" | newcode <id> | rename <id> \"Name\"   [--local]");
  process.exit(cmd ? 1 : 0);
}
