// ReConnect accounts and data API (Cloudflare D1). Providers sign in with email + password,
// patients with username + password. Everything a patient does (plans, sessions) is stored
// here so any device they sign in on shows the same data.
//
// Passwords: the browser stretches the password first (PBKDF2, 100,000 rounds, salted with the
// role and login name) and sends only that key; here it is hashed again with a per-account salt.
// The slow step runs in the browser because the Workers free plan allows ~10 ms of CPU a request.
//
// Sign-in gives a random token; only its SHA-256 is stored. Tokens last 60 days.

const TOKEN_DAYS = 60;
const MAX_BODY = 256 * 1024;
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const newId = (prefix) => prefix + randHex(8);
const nowIso = () => new Date().toISOString();

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const USERNAME = /^[a-z0-9._-]{3,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY = /^[0-9a-f]{64}$/; // the browser-stretched password

// Constant-time compare of two hex strings.
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function hashKey(key) { const salt = randHex(16); return { salt, hash: await sha256(salt + ":" + key) }; }

// ---------------------------------------------------------------- rows <-> app objects
function patientOut(row, providers) {
  let enabled = {}; try { enabled = JSON.parse(row.enabled || "{}"); } catch (_) {}
  return { id: row.id, name: row.name, username: row.username, side: row.side, enabled, providers, createdAt: row.created_at };
}
async function careOf(env, patientIds) {
  const out = {}; for (const id of patientIds) out[id] = [];
  if (!patientIds.length) return out;
  const { results } = await env.DB.prepare(`SELECT patient_id, provider_id FROM care WHERE patient_id IN (${patientIds.map(() => "?").join(",")})`).bind(...patientIds).all();
  for (const r of results) (out[r.patient_id] = out[r.patient_id] || []).push(r.provider_id);
  return out;
}
async function plansOf(env, ids) {
  const out = {};
  if (!ids.length) return out;
  const { results } = await env.DB.prepare(`SELECT patient_id, data FROM plans WHERE patient_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
  for (const r of results) { try { out[r.patient_id] = JSON.parse(r.data); } catch (_) {} }
  return out;
}
async function sessionsOf(env, ids) {
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(`SELECT data FROM sessions WHERE patient_id IN (${ids.map(() => "?").join(",")}) ORDER BY at`).bind(...ids).all();
  return results.map((r) => { try { return JSON.parse(r.data); } catch (_) { return null; } }).filter(Boolean);
}

// ---------------------------------------------------------------- auth
async function issueToken(env, role, userId) {
  const token = randHex(32);
  const expires = new Date(Date.now() + TOKEN_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO tokens (hash, role, user_id, expires) VALUES (?, ?, ?, ?)").bind(await sha256(token), role, userId, expires).run();
  return token;
}
async function who(env, request) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("Authorization") || "");
  if (!m) throw new HttpError(401, "Please sign in.");
  const row = await env.DB.prepare("SELECT role, user_id, expires FROM tokens WHERE hash = ?").bind(await sha256(m[1])).first();
  if (!row || row.expires < nowIso()) throw new HttpError(401, "Your sign-in has expired. Please sign in again.");
  const table = row.role === "provider" ? "providers" : "patients";
  const user = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(row.user_id).first();
  if (!user) throw new HttpError(401, "This account no longer exists.");
  return { role: row.role, id: row.user_id, user, tokenHash: await sha256(m[1]) };
}
const needRole = (me, role) => { if (me.role !== role) throw new HttpError(403, "Not allowed."); };
async function needCare(env, me, patientId) {
  needRole(me, "provider");
  const row = await env.DB.prepare("SELECT 1 AS ok FROM care WHERE patient_id = ? AND provider_id = ?").bind(patientId, me.id).first();
  if (!row) throw new HttpError(403, "This patient is not on your list.");
}
function meOut(me) {
  return me.role === "provider" ? { role: "provider", id: me.id, name: me.user.name, email: me.user.email }
    : { role: "patient", id: me.id, name: me.user.name, username: me.user.username };
}

async function newPatient(env, body) {
  const name = str(body.name, 80), username = str(body.username, 30).toLowerCase(), key = str(body.key, 64);
  if (!name) throw bad("Please type a name.");
  if (!USERNAME.test(username)) throw bad("Usernames are 3 to 30 letters or numbers (dots, dashes and underscores are fine too).");
  if (!KEY.test(key)) throw bad("Bad password.");
  if (await env.DB.prepare("SELECT 1 FROM patients WHERE username = ?").bind(username).first()) throw new HttpError(409, "That username is taken. Try another.");
  const { salt, hash } = await hashKey(key);
  const id = newId("p_"), side = body.side === "left" ? "left" : "right";
  await env.DB.prepare("INSERT INTO patients (id, name, username, pass_hash, salt, side, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, name, username, hash, salt, side, JSON.stringify({ sit2stand: false, balance: false }), nowIso()).run();
  return id;
}

// ---------------------------------------------------------------- routes
async function route(request, env, path) {
  const method = request.method;
  let body = {};
  if (method !== "GET") {
    const text = await request.text();
    if (text.length > MAX_BODY) throw new HttpError(413, "Too much data.");
    try { body = text ? JSON.parse(text) : {}; } catch (_) { throw bad("Bad JSON."); }
    if (!body || typeof body !== "object") throw bad("Bad JSON.");
  }

  if (path === "/api/health" && method === "GET") return { ok: true };

  if (path === "/api/signup" && method === "POST") {
    if (body.role === "provider") {
      const name = str(body.name, 80), email = str(body.email, 120).toLowerCase(), key = str(body.key, 64);
      if (!name) throw bad("Please type your name.");
      if (!EMAIL.test(email)) throw bad("Please type a valid email.");
      if (!KEY.test(key)) throw bad("Bad password.");
      if (await env.DB.prepare("SELECT 1 FROM providers WHERE email = ?").bind(email).first()) throw new HttpError(409, "There is already an account with that email. Sign in instead.");
      const { salt, hash } = await hashKey(key), id = newId("pr_");
      await env.DB.prepare("INSERT INTO providers (id, name, email, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, name, email, hash, salt, nowIso()).run();
      return { token: await issueToken(env, "provider", id) };
    }
    if (body.role === "patient") return { token: await issueToken(env, "patient", await newPatient(env, body)) };
    throw bad("role must be patient or provider");
  }

  if (path === "/api/login" && method === "POST") {
    const login = str(body.login, 120).toLowerCase(), key = str(body.key, 64);
    const row = body.role === "provider" ? await env.DB.prepare("SELECT id, pass_hash, salt FROM providers WHERE email = ?").bind(login).first()
      : body.role === "patient" ? await env.DB.prepare("SELECT id, pass_hash, salt FROM patients WHERE username = ?").bind(login).first() : null;
    const ok = row && KEY.test(key) && same(await sha256(row.salt + ":" + key), row.pass_hash);
    if (!ok) throw new HttpError(401, body.role === "provider" ? "That email and password don't match." : "That username and password don't match.");
    return { token: await issueToken(env, body.role, row.id) };
  }

  const me = await who(env, request);

  if (path === "/api/logout" && method === "POST") {
    await env.DB.prepare("DELETE FROM tokens WHERE hash = ?").bind(me.tokenHash).run();
    return { ok: true };
  }

  // Everything this account may see, in the shape the app stores locally.
  if (path === "/api/data" && method === "GET") {
    if (me.role === "patient") {
      const care = await careOf(env, [me.id]);
      return { me: meOut(me), patients: [patientOut(me.user, care[me.id])], plans: await plansOf(env, [me.id]), sessions: await sessionsOf(env, [me.id]) };
    }
    const { results: mine } = await env.DB.prepare("SELECT p.* FROM patients p JOIN care c ON c.patient_id = p.id WHERE c.provider_id = ? ORDER BY p.name").bind(me.id).all();
    // Sign-ups: patients no provider has added yet. Only name, side and when they joined.
    const { results: waiting } = await env.DB.prepare("SELECT id, name, side, created_at FROM patients WHERE id NOT IN (SELECT patient_id FROM care) ORDER BY created_at DESC LIMIT 200").all();
    const ids = mine.map((r) => r.id), care = await careOf(env, ids);
    return {
      me: meOut(me),
      patients: mine.map((r) => patientOut(r, care[r.id])).concat(waiting.map((r) => ({ id: r.id, name: r.name, side: r.side, enabled: {}, providers: [], createdAt: r.created_at }))),
      plans: await plansOf(env, ids), sessions: await sessionsOf(env, ids),
    };
  }

  // Provider: add a patient with a username and password they can sign in with.
  if (path === "/api/patients" && method === "POST") {
    needRole(me, "provider");
    const id = await newPatient(env, body);
    await env.DB.prepare("INSERT INTO care (patient_id, provider_id) VALUES (?, ?)").bind(id, me.id).run();
    return { id };
  }

  let m;
  if ((m = /^\/api\/patients\/([\w-]+)\/approve$/.exec(path)) && method === "POST") {
    needRole(me, "provider");
    const id = m[1];
    if (!(await env.DB.prepare("SELECT 1 FROM patients WHERE id = ?").bind(id).first())) throw new HttpError(404, "No such patient.");
    if (await env.DB.prepare("SELECT 1 FROM care WHERE patient_id = ?").bind(id).first()) throw new HttpError(409, "Another provider has already added this patient.");
    await env.DB.prepare("INSERT INTO care (patient_id, provider_id) VALUES (?, ?)").bind(id, me.id).run();
    return { ok: true };
  }
  if ((m = /^\/api\/patients\/([\w-]+)$/.exec(path)) && method === "PUT") {
    await needCare(env, me, m[1]);
    const enabled = body.enabled && typeof body.enabled === "object" ? Object.fromEntries(Object.entries(body.enabled).filter(([k]) => /^[\w-]{1,40}$/.test(k)).map(([k, v]) => [k, !!v])) : null;
    if (!enabled) throw bad("enabled must be an object");
    await env.DB.prepare("UPDATE patients SET enabled = ? WHERE id = ?").bind(JSON.stringify(enabled), m[1]).run();
    return { ok: true };
  }
  if ((m = /^\/api\/patients\/([\w-]+)\/password$/.exec(path)) && method === "POST") {
    await needCare(env, me, m[1]);
    const key = str(body.key, 64); if (!KEY.test(key)) throw bad("Bad password.");
    const { salt, hash } = await hashKey(key);
    await env.DB.batch([
      env.DB.prepare("UPDATE patients SET pass_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, m[1]),
      env.DB.prepare("DELETE FROM tokens WHERE role = 'patient' AND user_id = ?").bind(m[1]), // sign out their devices
    ]);
    return { ok: true };
  }
  if ((m = /^\/api\/plans\/([\w-]+)$/.exec(path)) && method === "PUT") {
    await needCare(env, me, m[1]);
    const plan = body.plan;
    if (!plan || typeof plan !== "object" || !Array.isArray(plan.days) || typeof plan.start !== "string") throw bad("Bad plan.");
    plan.patientId = m[1];
    await env.DB.prepare("INSERT INTO plans (patient_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(patient_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .bind(m[1], JSON.stringify(plan), nowIso()).run();
    return { ok: true };
  }

  // Patient: record a session, add how it felt, or clear their log.
  if (path === "/api/sessions" && method === "POST") {
    needRole(me, "patient");
    const s = body.session;
    if (!s || typeof s !== "object" || typeof s.at !== "string" || !s.at) throw bad("Bad session.");
    s.patientId = me.id;
    await env.DB.prepare("INSERT OR IGNORE INTO sessions (patient_id, at, data) VALUES (?, ?, ?)").bind(me.id, s.at, JSON.stringify(s)).run();
    return { ok: true };
  }
  if (path === "/api/sessions" && method === "PATCH") {
    needRole(me, "patient");
    const row = await env.DB.prepare("SELECT data FROM sessions WHERE patient_id = ? AND at = ?").bind(me.id, str(body.at, 40)).first();
    if (!row) throw new HttpError(404, "No such session.");
    const s = JSON.parse(row.data), patch = body.patch || {};
    if (typeof patch.feel === "string") s.feel = patch.feel.slice(0, 20);
    await env.DB.prepare("UPDATE sessions SET data = ? WHERE patient_id = ? AND at = ?").bind(JSON.stringify(s), me.id, s.at).run();
    return { ok: true };
  }
  if (path === "/api/sessions" && method === "DELETE") {
    needRole(me, "patient");
    await env.DB.prepare("DELETE FROM sessions WHERE patient_id = ?").bind(me.id).run();
    return { ok: true };
  }

  throw new HttpError(404, "Not found");
}

// CORS: the site (GitHub Pages) calls this from another origin with a Bearer token (no cookies).
export async function handleApi(request, env, path) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const okOrigin = !allowed.length || allowed.includes(origin);
  const cors = {
    "Access-Control-Allow-Origin": allowed.length ? (okOrigin ? origin : allowed[0]) : "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, cors) });
  if (!okOrigin) return json(403, { error: "Origin not allowed" });
  if (!env.DB) return json(503, { error: "The accounts database is not set up yet." });
  try {
    return json(200, await route(request, env, path));
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "Something went wrong on the server." });
  }
}
