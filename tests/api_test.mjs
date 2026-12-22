// Accounts API security test: facility codes, who can see and change what, limits on wrong guesses,
// and Google sign-in (with test ID tokens signed by a key made here, which the local server is told
// to trust through GOOGLE_JWKS; the live server only trusts Google's published keys).
//
//   cd relay && npx wrangler d1 migrations apply reconnect --local
//   node ../tests/api_test.mjs          (starts its own `wrangler dev` on port 8788)
import { spawn, execFileSync } from "node:child_process";
import { generateKeyPairSync, createSign, webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";

const relay = fileURLToPath(new URL("../relay/", import.meta.url));
const wrangler = relay + "node_modules/wrangler/bin/wrangler.js";
const PORT = 8788, API = `http://127.0.0.1:${PORT}`, CLIENT = "test-client.apps.googleusercontent.com";
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "PASS " : "FAIL ") + msg); if (!ok) failures++; };

// ---- a test signing key standing in for Google's
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = Object.assign(publicKey.export({ format: "jwk" }), { kid: "test-kid", alg: "RS256", use: "sig" });
const b64u = (b) => Buffer.from(b).toString("base64url");
function idToken(claims, opts = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = Object.assign({ iss: "https://accounts.google.com", aud: CLIENT, iat: now, exp: now + 3600, email_verified: true }, claims);
  const head = b64u(JSON.stringify({ alg: "RS256", kid: opts.kid || "test-kid", typ: "JWT" })) + "." + b64u(JSON.stringify(body));
  const sig = createSign("RSA-SHA256").update(head).sign(opts.key || privateKey);
  return head + "." + b64u(sig);
}

// ---- facilities (made the way the owners make them)
const made = (name) => execFileSync(process.execPath, [relay + "scripts/facility.mjs", "add", name, "--local"], { cwd: relay, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const codeOf = (out) => /join code: (\S+)/.exec(out)[1];
const A = codeOf(made("API Test Clinic A")), B = codeOf(made("API Test Clinic B"));

// ---- start the server
const dev = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--var", "GOOGLE_CLIENT_ID:" + CLIENT, "--var", "GOOGLE_JWKS:" + JSON.stringify({ keys: [jwk] })],
  { cwd: relay, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; dev.stdout.on("data", (d) => (log += d)); dev.stderr.on("data", (d) => (log += d));
const stop = () => { try { dev.kill(); } catch (_) {} };
process.on("exit", stop);
for (let i = 0; ; i++) {
  try { if ((await fetch(API + "/api/health")).ok) break; } catch (_) {}
  if (i > 120) { console.log(log); throw new Error("wrangler dev did not start"); }
  await new Promise((r) => setTimeout(r, 500));
}

// ---- helpers
let ipN = 0; const freshIp = () => "10.0." + Math.floor(++ipN / 250) + "." + (ipN % 250); // CF-Connecting-IP is set by Cloudflare live; locally the test sets it
async function call(method, path, body, token, ip = "10.9.9.9") {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
// The browser stretches passwords; any 64-hex string stands in for that here.
const key = async (s) => Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("hex");
const stamp = Date.now().toString(36);

// ---- facility codes
let r = await call("GET", "/api/facility?code=" + A.toLowerCase().replace("-", " "), undefined, null, freshIp());
check(r.status === 200 && r.data.name === "API Test Clinic A", "a facility code shows its facility (any case, dash or space)");
r = await call("POST", "/api/signup", { role: "provider", name: "No Code", email: `nocode${stamp}@x.org`, key: await key("x") }, null, freshIp());
check(r.status === 400, "sign-up without a facility code is refused");
r = await call("POST", "/api/signup", { role: "patient", name: "Bad Code", username: `bad${stamp}`, key: await key("x"), code: "AAAA-AAAA" }, null, freshIp());
check(r.status === 400 && /facility code/.test(r.data.error), "a wrong facility code is refused");
const guessIp = freshIp(); let locked = false;
for (let i = 0; i < 25 && !locked; i++) locked = (await call("GET", "/api/facility?code=ZZZZ" + String(1000 + i).replace(/[01]/g, "Z"), undefined, null, guessIp)).status === 429;
check(locked, "guessing facility codes is locked after 20 tries");
r = await call("GET", "/api/facility?code=" + A, undefined, null, guessIp);
check(r.status === 429, "even a right code waits out the lock from that address");

// ---- accounts at two facilities
const sign = async (body) => (await call("POST", "/api/signup", body, null, freshIp())).data.token;
const provA = await sign({ role: "provider", name: "Dr A", email: `a${stamp}@x.org`, key: await key("pa"), code: A });
const provA2 = await sign({ role: "provider", name: "Dr A2", email: `a2${stamp}@x.org`, key: await key("pa2"), code: A });
const provB = await sign({ role: "provider", name: "Dr B", email: `b${stamp}@x.org`, key: await key("pb"), code: B });
const patA = await sign({ role: "patient", name: "Pat A", username: `pata${stamp}`, key: await key("pt"), side: "left", code: A });
check(provA && provA2 && provB && patA, "providers and patients sign up with a facility code");
const meA = (await call("GET", "/api/data", undefined, patA)).data.me;
check(meA.facility && meA.facility.name === "API Test Clinic A", "the patient's account shows their facility");

const listOf = async (t) => (await call("GET", "/api/data", undefined, t)).data.patients.map((p) => p.id);
check((await listOf(provA)).includes(meA.id) && (await listOf(provA2)).includes(meA.id), "every provider at the facility sees the patient who signed up there, no approval step");
check(!(await listOf(provB)).includes(meA.id), "a provider at another facility does not see them");
const plan = { start: "2026-12-01", days: [] };
check((await call("PUT", "/api/plans/" + meA.id, { plan }, provA2)).status === 200, "any provider at the facility can assign the patient's plan");
check((await call("PUT", "/api/plans/" + meA.id, { plan }, provB)).status === 403, "a provider at another facility cannot");
check((await call("POST", "/api/patients/" + meA.id + "/password", { key: await key("z") }, provB)).status === 403, "or reset that patient's password");
check((await call("PUT", "/api/plans/" + meA.id, { plan }, patA)).status === 403, "a patient cannot change plans");
const sideOf = async (t, id) => (await call("GET", "/api/data", undefined, t)).data.patients.find((p) => p.id === id).side;
check((await call("PUT", "/api/patients/" + meA.id, { side: "left" }, provA2)).status === 200 && (await sideOf(provA, meA.id)) === "left", "a provider at the facility can switch the patient's affected side");
check((await call("PUT", "/api/patients/" + meA.id, { enabled: {}, side: "right" }, provA)).status === 200 && (await sideOf(provA, meA.id)) === "right", "and switch it back along with the standing-exercise switches");
check((await call("PUT", "/api/patients/" + meA.id, { side: "up" }, provA)).status === 400, "a side other than left or right is refused");
check((await call("PUT", "/api/patients/" + meA.id, { side: "left" }, provB)).status === 403, "a provider at another facility cannot switch the side");
check((await call("PUT", "/api/patients/" + meA.id, { side: "left" }, patA)).status === 403, "a patient cannot switch their own side");
const added = await call("POST", "/api/patients", { name: "Added", username: `added${stamp}`, key: await key("ad"), side: "right" }, provA);
check(added.status === 200 && (await listOf(provA2)).includes(added.data.id) && !(await listOf(provB)).includes(added.data.id), "a patient a provider adds joins that provider's facility");
check((await call("POST", "/api/patients/" + meA.id + "/approve", {}, provB)).status === 404, "the old approve-to-claim route is gone");

// ---- wrong passwords
const login = (k, ip) => call("POST", "/api/login", { role: "patient", login: `pata${stamp}`, key: k }, null, ip);
check((await login(await key("pt"), freshIp())).status === 200, "the right password signs in");
let lastWrong;
for (let i = 0; i < 8; i++) lastWrong = await login(await key("wrong" + i), freshIp());
check(lastWrong.status === 401, "wrong passwords are refused");
check((await login(await key("pt"), freshIp())).status === 429, "after 8 wrong passwords that username is locked for 15 minutes, even from another address");
const ipLock = freshIp(); let ipLocked = false;
for (let i = 0; i < 45 && !ipLocked; i++) ipLocked = (await call("POST", "/api/login", { role: "provider", login: `nobody${i}${stamp}@x.org`, key: await key("x") }, null, ipLock)).status === 429;
check(ipLocked, "one address trying many accounts is locked too");

// ---- Google
const gProv = { sub: "g-prov-" + stamp, email: `gdoc${stamp}@gmail.com`, name: "Dr Google" };
r = await call("POST", "/api/google", { role: "provider", credential: idToken(gProv) }, null, freshIp());
check(r.status === 200 && r.data.needCode && r.data.email === gProv.email, "a new Google provider is asked for a facility code");
r = await call("POST", "/api/google", { role: "provider", credential: idToken(gProv), code: B }, null, freshIp());
check(r.status === 200 && r.data.token, "with the code the Google provider account is made");
check(!(await listOf(r.data.token)).includes(meA.id), "and it sees only its own facility's patients");
r = await call("POST", "/api/google", { role: "provider", credential: idToken(gProv) }, null, freshIp());
check(r.status === 200 && r.data.token && !r.data.needCode, "the same Google account signs straight in next time");
check((await call("POST", "/api/login", { role: "provider", login: gProv.email, key: await key("") }, null, freshIp())).status === 401, "a Google-only account has no password that works");

r = await call("POST", "/api/google", { role: "provider", credential: idToken({ sub: "g-link-" + stamp, email: `a${stamp}@x.org`, name: "Dr A" }) }, null, freshIp());
const linked = r.data.token && (await call("GET", "/api/data", undefined, r.data.token)).data.me;
check(linked && linked.email === `a${stamp}@x.org` && linked.google, "Google with a verified email links to that provider's password account");
r = await call("POST", "/api/google", { role: "provider", credential: idToken({ sub: "g-unv-" + stamp, email: `a2${stamp}@x.org`, email_verified: false }) }, null, freshIp());
check(r.status === 400, "an unverified Google email is never linked to a provider account");

const gPat = { sub: "g-pat-" + stamp, email: `maria.g${stamp}@gmail.com`, name: "Maria G" };
r = await call("POST", "/api/google", { role: "patient", credential: idToken(gPat), code: A, side: "left", name: "Maria" }, null, freshIp());
const gPatMe = r.data.token && (await call("GET", "/api/data", undefined, r.data.token)).data;
check(gPatMe && gPatMe.me.name === "Maria" && gPatMe.patients[0].side === "left" && /^maria\.g/.test(gPatMe.me.username), "a patient signs up with Google, their name, side and facility code");
check((await listOf(provA)).includes(gPatMe.me.id), "and shows up for the providers at that facility");

const bad = async (tok, why) => check((await call("POST", "/api/google", { role: "patient", credential: tok, code: A }, null, freshIp())).status === 401, "Google token refused: " + why);
const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
await bad(idToken(gPat, { key: other }), "signed by someone else");
await bad(idToken(Object.assign({}, gPat, { aud: "another-app" })), "made for another app");
await bad(idToken(Object.assign({}, gPat, { iss: "https://evil.example" })), "wrong issuer");
await bad(idToken(Object.assign({}, gPat, { exp: Math.floor(Date.now() / 1000) - 10 })), "expired");
const t = idToken(gPat).split("."); t[1] = b64u(JSON.stringify(Object.assign({}, gPat, { sub: "someone-else", aud: CLIENT, iss: "accounts.google.com", exp: 9e9 })));
await bad(t.join("."), "changed after signing");
await bad("not.a.token", "garbage");

stop();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
