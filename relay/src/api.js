// ReConnect accounts and data API (Cloudflare D1). Providers sign in with email + password,
// patients with username + password, and either can use "Continue with Google". Everything a
// patient does (plans, sessions) is stored here so any device they sign in on shows the same data.
//
// Facilities: every account belongs to one facility, joined with the facility's code at sign-up.
// A provider sees and plans for every patient at their facility, and no one else's. Facilities and
// their codes are made by the site's owners with scripts/facility.mjs, never through this API.
//
// Passwords: the browser stretches the password first (PBKDF2, 100,000 rounds, salted with the
// role and login name) and sends only that key; here it is hashed again with a per-account salt.
// The slow step runs in the browser because the Workers free plan allows ~10 ms of CPU a request.
//
// Sign-in gives a random token; only its SHA-256 is stored. Tokens last 60 days.
//
// Wrong guesses are limited: 8 wrong passwords for one login name, or 40 from one network address,
// lock sign-in for 15 minutes; 20 wrong facility codes from one address do the same for codes.

const TOKEN_DAYS = 60;
const LIMIT_MIN = 15;
const LIMITS = { login: 8, ip: 40, code: 20 };
const GOOGLE_ISS = ["accounts.google.com", "https://accounts.google.com"];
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
const plain = (v, max) => str(v, max).replace(/[<>]/g, ""); // names shown to others: no HTML
const USERNAME = /^[a-z0-9._-]{3,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY = /^[0-9a-f]{64}$/; // the browser-stretched password
const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const normCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const showCode = (c) => c.slice(0, 4) + "-" + c.slice(4);

// Constant-time compare of two hex strings.
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Stored app data (plans, sessions) is shown in other people's browsers, so no string in it may carry
// HTML: < and > become look-alike angle quotes, numbers must be finite, and prototype keys are dropped.
// The app never needs real angle brackets in this data.
function clean(v, depth = 0) {
  if (depth > 12) return null;
  if (typeof v === "string") return v.replace(/</g, "\u2039").replace(/>/g, "\u203a");
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean" || v === null) return v;
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  if (typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (k !== "__proto__" && k !== "constructor" && k !== "prototype") o[clean(k)] = clean(x, depth + 1);
    return o;
  }
  return null;
}
async function hashKey(key) { const salt = randHex(16); return { salt, hash: await sha256(salt + ":" + key) }; }

// ---------------------------------------------------------------- rows <-> app objects
function patientOut(row, providers) {
  let enabled = {}; try { enabled = JSON.parse(row.enabled || "{}"); } catch (_) {}
  return { id: row.id, name: row.name, username: row.username, side: row.side, enabled, providers, createdAt: row.created_at, google: !!row.google_sub };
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
// A provider may change a patient only at their own facility.
async function needFacility(env, me, patientId) {
  needRole(me, "provider");
  const row = await env.DB.prepare("SELECT facility_id FROM patients WHERE id = ?").bind(patientId).first();
  if (!row || !me.user.facility_id || row.facility_id !== me.user.facility_id) throw new HttpError(403, "This patient is not at your facility.");
}
async function facilityOf(env, id) {
  return id ? await env.DB.prepare("SELECT id, name FROM facilities WHERE id = ?").bind(id).first() : null;
}
async function meOut(env, me) {
  const f = await facilityOf(env, me.user.facility_id), facility = f ? { id: f.id, name: f.name } : null;
  return me.role === "provider" ? { role: "provider", id: me.id, name: me.user.name, email: me.user.email, facility, google: !!me.user.google_sub }
    : { role: "patient", id: me.id, name: me.user.name, username: me.user.username, facility, google: !!me.user.google_sub };
}

// ---------------------------------------------------------------- audit log (migrations/0003_audit.sql)
// Never lets a logging problem break the request: if the table isn't there yet, the request still works.
async function audit(env, request, role, actorId, action, patientId) {
  try {
    await env.DB.prepare("INSERT INTO audit (at, actor_role, actor_id, action, patient_id, ip) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(nowIso(), role, actorId || null, action, patientId || null, ipOf(request)).run();
  } catch (e) { console.error("audit", e && e.message); }
}
// Reads: once an hour per sign-in, so the app's one-a-minute refresh doesn't fill the log.
async function auditRead(env, request, me) {
  try {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const seen = await env.DB.prepare("SELECT 1 FROM audit WHERE actor_id = ? AND action = 'read' AND at > ? AND ip = ? LIMIT 1").bind(me.id, since, ipOf(request)).first();
    if (!seen) await audit(env, request, me.role, me.id, "read", me.role === "patient" ? me.id : null);
  } catch (e) { console.error("audit", e && e.message); }
}

// ---------------------------------------------------------------- limits on wrong guesses
const ipOf = (request) => request.headers.get("CF-Connecting-IP") || "local";
async function checkLimit(env, key, max) {
  const row = await env.DB.prepare("SELECT count, reset_at FROM attempts WHERE key = ?").bind(key).first();
  if (row && row.reset_at > nowIso() && row.count >= max) throw new HttpError(429, `Too many tries. Please wait ${LIMIT_MIN} minutes and try again.`);
}
async function countMiss(env, key) {
  const reset = new Date(Date.now() + LIMIT_MIN * 6e4).toISOString(), now = nowIso();
  await env.DB.prepare(`INSERT INTO attempts (key, count, reset_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END, reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END`)
    .bind(key, reset, now, now).run();
}

// The facility for a typed join code, counting wrong codes per network address.
async function facilityByCode(env, request, code) {
  const ipKey = "code:" + ipOf(request);
  await checkLimit(env, ipKey, LIMITS.code);
  const c = normCode(code);
  const f = c.length === 8 ? await env.DB.prepare("SELECT id, name FROM facilities WHERE code = ?").bind(c).first() : null;
  if (!f) { await countMiss(env, ipKey); throw bad("That facility code isn't right. Check it with your clinic or therapist."); }
  return f;
}

// ---------------------------------------------------------------- Google sign-in
// The browser gets an ID token (a JWT signed by Google) from Google's sign-in button; it is checked
// here against Google's public keys, this site's client ID, the issuer and the expiry.
let googleKeys = { keys: [], at: 0 };
async function googleKey(env, kid) {
  if (env.GOOGLE_JWKS) return JSON.parse(env.GOOGLE_JWKS).keys.find((k) => k.kid === kid); // local tests only
  const fresh = Date.now() - googleKeys.at < 3600e3;
  let k = fresh && googleKeys.keys.find((x) => x.kid === kid);
  if (!k) {
    const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if (!r.ok) throw new HttpError(503, "Google sign-in is not answering. Try again in a minute.");
    googleKeys = { keys: (await r.json()).keys || [], at: Date.now() };
    k = googleKeys.keys.find((x) => x.kid === kid);
  }
  return k;
}
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function verifyGoogle(env, credential) {
  const ids = String(env.GOOGLE_CLIENT_ID || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!ids.length) throw new HttpError(503, "Google sign-in is not set up yet.");
  const parts = String(credential || "").split(".");
  const no = () => new HttpError(401, "Google sign-in didn't work. Please try again.");
  if (parts.length !== 3) throw no();
  let head, claims;
  try { head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch (_) { throw no(); }
  if (head.alg !== "RS256") throw no();
  const jwk = await googleKey(env, head.kid);
  if (!jwk) throw no();
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  const now = Date.now() / 1000;
  if (!ok || !GOOGLE_ISS.includes(claims.iss) || !ids.includes(claims.aud) || !(claims.exp > now) || (claims.iat && claims.iat > now + 300) || typeof claims.sub !== "string" || !claims.sub) throw no();
  return claims;
}
// A free username for a patient who signed up with Google (shown to their provider).
async function freeUsername(env, base) {
  const stem = (String(base || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 20) || "patient").padEnd(3, "0");
  for (let i = 0; i < 20; i++) {
    const u = i ? stem + "." + (Math.floor(Math.random() * 9000) + 1000) : stem;
    if (!(await env.DB.prepare("SELECT 1 FROM patients WHERE username = ?").bind(u).first())) return u;
  }
  return "patient." + randHex(4);
}

async function newPatient(env, body, facilityId, google) {
  const name = plain(body.name, 80);
  if (!name) throw bad("Please type a name.");
  let username, hash = "", salt = "";
  if (google) username = await freeUsername(env, String(google.email || "").split("@")[0]);
  else {
    username = str(body.username, 30).toLowerCase();
    const key = str(body.key, 64);
    if (!USERNAME.test(username)) throw bad("Usernames are 3 to 30 letters or numbers (dots, dashes and underscores are fine too).");
    if (!KEY.test(key)) throw bad("Bad password.");
    if (await env.DB.prepare("SELECT 1 FROM patients WHERE username = ?").bind(username).first()) throw new HttpError(409, "That username is taken. Try another.");
    ({ salt, hash } = await hashKey(key));
  }
  const id = newId("p_"), side = body.side === "left" ? "left" : "right";
  await env.DB.prepare("INSERT INTO patients (id, name, username, pass_hash, salt, side, enabled, created_at, facility_id, google_sub) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, name, username, hash, salt, side, JSON.stringify({ sit2stand: false, balance: false }), nowIso(), facilityId, google ? google.sub : null).run();
  return id;
}
async function newProvider(env, f, facilityId, google) {
  const name = plain(f.name, 80), email = str(f.email, 120).toLowerCase();
  if (!name) throw bad("Please type your name.");
  if (!EMAIL.test(email)) throw bad("Please type a valid email.");
  if (await env.DB.prepare("SELECT 1 FROM providers WHERE email = ?").bind(email).first()) throw new HttpError(409, "There is already an account with that email. Sign in instead.");
  let hash = "", salt = "";
  if (!google) { const key = str(f.key, 64); if (!KEY.test(key)) throw bad("Bad password."); ({ salt, hash } = await hashKey(key)); }
  const id = newId("pr_");
  await env.DB.prepare("INSERT INTO providers (id, name, email, pass_hash, salt, created_at, facility_id, google_sub) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, name, email, hash, salt, nowIso(), facilityId, google ? google.sub : null).run();
  return id;
}

// ---------------------------------------------------------------- routes
async function route(request, env, path, url) {
  const method = request.method;
  let body = {};
  if (method !== "GET") {
    const text = await request.text();
    if (text.length > MAX_BODY) throw new HttpError(413, "Too much data.");
    try { body = text ? JSON.parse(text) : {}; } catch (_) { throw bad("Bad JSON."); }
    if (!body || typeof body !== "object") throw bad("Bad JSON.");
  }

  if (path === "/api/health" && method === "GET") return { ok: true, google: !!env.GOOGLE_CLIENT_ID };

  // Sign-up form: show which facility a typed code belongs to.
  if (path === "/api/facility" && method === "GET") {
    const f = await facilityByCode(env, request, url.searchParams.get("code"));
    return { name: f.name };
  }

  if (path === "/api/signup" && method === "POST") {
    if (body.role !== "provider" && body.role !== "patient") throw bad("role must be patient or provider");
    const f = await facilityByCode(env, request, body.code);
    const id = body.role === "provider" ? await newProvider(env, body, f.id, null) : await newPatient(env, body, f.id, null);
    await audit(env, request, body.role, id, "signup", body.role === "patient" ? id : null);
    return { token: await issueToken(env, body.role, id) };
  }

  if (path === "/api/login" && method === "POST") {
    if (body.role !== "provider" && body.role !== "patient") throw bad("role must be patient or provider");
    const login = str(body.login, 120).toLowerCase(), key = str(body.key, 64);
    const loginKey = "login:" + body.role + ":" + login, ipKey = "ip:" + ipOf(request);
    await checkLimit(env, loginKey, LIMITS.login);
    await checkLimit(env, ipKey, LIMITS.ip);
    const row = body.role === "provider" ? await env.DB.prepare("SELECT id, pass_hash, salt FROM providers WHERE email = ?").bind(login).first()
      : await env.DB.prepare("SELECT id, pass_hash, salt FROM patients WHERE username = ?").bind(login).first();
    // Hash even when there is no such account, so the answer takes the same time either way.
    const got = await sha256((row ? row.salt : "0".repeat(32)) + ":" + key);
    const ok = !!(row && row.pass_hash && KEY.test(key) && same(got, row.pass_hash));
    if (!ok) {
      await countMiss(env, loginKey); await countMiss(env, ipKey);
      await audit(env, request, "anon", row ? row.id : null, "login_failed", null);
      throw new HttpError(401, body.role === "provider" ? "That email and password don't match." : "That username and password don't match.");
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM attempts WHERE key = ? OR reset_at < ?").bind(loginKey, nowIso()),
      env.DB.prepare("DELETE FROM tokens WHERE expires < ?").bind(nowIso()),
    ]);
    await audit(env, request, body.role, row.id, "login", body.role === "patient" ? row.id : null);
    return { token: await issueToken(env, body.role, row.id) };
  }

  // "Continue with Google". A known Google account signs in. A provider whose email (checked by Google)
  // already has a password account gets Google added to it. Anyone else is new: without a facility
  // code the answer is { needCode }, and the browser asks for the code and sends the same credential again.
  if (path === "/api/google" && method === "POST") {
    if (body.role !== "provider" && body.role !== "patient") throw bad("role must be patient or provider");
    const g = await verifyGoogle(env, body.credential), table = body.role === "provider" ? "providers" : "patients";
    const known = await env.DB.prepare(`SELECT id FROM ${table} WHERE google_sub = ?`).bind(g.sub).first();
    if (known) { await audit(env, request, body.role, known.id, "login", body.role === "patient" ? known.id : null); return { token: await issueToken(env, body.role, known.id) }; }
    const email = String(g.email || "").toLowerCase();
    if (body.role === "provider") {
      if (!email || g.email_verified !== true) throw new HttpError(400, "Your Google account needs a verified email to sign in as a provider.");
      const byEmail = await env.DB.prepare("SELECT id FROM providers WHERE email = ?").bind(email).first();
      if (byEmail) {
        await env.DB.prepare("UPDATE providers SET google_sub = ? WHERE id = ?").bind(g.sub, byEmail.id).run();
        return { token: await issueToken(env, "provider", byEmail.id) };
      }
    }
    if (!body.code) return { needCode: true, name: str(g.name, 80), email };
    const f = await facilityByCode(env, request, body.code);
    const id = body.role === "provider" ? await newProvider(env, { name: g.name || email, email }, f.id, g)
      : await newPatient(env, { name: str(body.name, 80) || g.name || "Patient", side: body.side }, f.id, g);
    return { token: await issueToken(env, body.role, id) };
  }

  const me = await who(env, request);

  if (path === "/api/logout" && method === "POST") {
    await env.DB.prepare("DELETE FROM tokens WHERE hash = ?").bind(me.tokenHash).run();
    await audit(env, request, me.role, me.id, "logout", null);
    return { ok: true };
  }

  // Everything this account may see, in the shape the app stores locally.
  if (path === "/api/data" && method === "GET") {
    await auditRead(env, request, me);
    if (me.role === "patient") {
      return { me: await meOut(env, me), patients: [patientOut(me.user, [])], plans: await plansOf(env, [me.id]), sessions: await sessionsOf(env, [me.id]) };
    }
    // Every patient at the provider's facility; each is listed as this provider's (the app's "My patients").
    const { results: mine } = me.user.facility_id
      ? await env.DB.prepare("SELECT * FROM patients WHERE facility_id = ? ORDER BY name").bind(me.user.facility_id).all() : { results: [] };
    const ids = mine.map((r) => r.id);
    return { me: await meOut(env, me), patients: mine.map((r) => patientOut(r, [me.id])), plans: await plansOf(env, ids), sessions: await sessionsOf(env, ids) };
  }

  // Provider: add a patient at their facility, with a username and password they can sign in with.
  if (path === "/api/patients" && method === "POST") {
    needRole(me, "provider");
    if (!me.user.facility_id) throw new HttpError(403, "Your account isn't at a facility.");
    const id = await newPatient(env, body, me.user.facility_id, null);
    await audit(env, request, "provider", me.id, "patient_add", id);
    return { id };
  }

  let m;
  if ((m = /^\/api\/patients\/([\w-]+)$/.exec(path)) && method === "PUT") {
    await needFacility(env, me, m[1]);
    const enabled = body.enabled && typeof body.enabled === "object" ? Object.fromEntries(Object.entries(body.enabled).filter(([k]) => /^[\w-]{1,40}$/.test(k)).map(([k, v]) => [k, !!v])) : null;
    if (body.side !== undefined && body.side !== "left" && body.side !== "right") throw bad("side must be left or right");
    if (!enabled && body.side === undefined) throw bad("enabled must be an object");
    if (enabled) await env.DB.prepare("UPDATE patients SET enabled = ? WHERE id = ?").bind(JSON.stringify(enabled), m[1]).run();
    if (body.side !== undefined) await env.DB.prepare("UPDATE patients SET side = ? WHERE id = ?").bind(body.side, m[1]).run();
    await audit(env, request, "provider", me.id, "patient_update", m[1]);
    return { ok: true };
  }
  if ((m = /^\/api\/patients\/([\w-]+)\/password$/.exec(path)) && method === "POST") {
    await needFacility(env, me, m[1]);
    const key = str(body.key, 64); if (!KEY.test(key)) throw bad("Bad password.");
    const { salt, hash } = await hashKey(key);
    await env.DB.batch([
      env.DB.prepare("UPDATE patients SET pass_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, m[1]),
      env.DB.prepare("DELETE FROM tokens WHERE role = 'patient' AND user_id = ?").bind(m[1]), // sign out their devices
    ]);
    await audit(env, request, "provider", me.id, "password_reset", m[1]);
    return { ok: true };
  }
  if ((m = /^\/api\/plans\/([\w-]+)$/.exec(path)) && method === "PUT") {
    await needFacility(env, me, m[1]);
    const plan = clean(body.plan);
    if (!plan || typeof plan !== "object" || Array.isArray(plan) || !Array.isArray(plan.days) || typeof plan.start !== "string") throw bad("Bad plan.");
    plan.patientId = m[1];
    await env.DB.prepare("INSERT INTO plans (patient_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(patient_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .bind(m[1], JSON.stringify(plan), nowIso()).run();
    await audit(env, request, "provider", me.id, "plan_save", m[1]);
    return { ok: true };
  }

  // Patient: record a session, add how it felt, or clear their log.
  if (path === "/api/sessions" && method === "POST") {
    needRole(me, "patient");
    const s = clean(body.session);
    if (!s || typeof s !== "object" || Array.isArray(s) || typeof s.at !== "string" || !s.at || s.at.length > 40) throw bad("Bad session.");
    s.patientId = me.id;
    await env.DB.prepare("INSERT OR IGNORE INTO sessions (patient_id, at, data) VALUES (?, ?, ?)").bind(me.id, s.at, JSON.stringify(s)).run();
    await audit(env, request, "patient", me.id, "session_add", me.id);
    return { ok: true };
  }
  if (path === "/api/sessions" && method === "PATCH") {
    needRole(me, "patient");
    const row = await env.DB.prepare("SELECT data FROM sessions WHERE patient_id = ? AND at = ?").bind(me.id, str(body.at, 40)).first();
    if (!row) throw new HttpError(404, "No such session.");
    const s = JSON.parse(row.data), patch = body.patch || {};
    if (typeof patch.feel === "string") s.feel = clean(patch.feel.slice(0, 20));
    await env.DB.prepare("UPDATE sessions SET data = ? WHERE patient_id = ? AND at = ?").bind(JSON.stringify(s), me.id, s.at).run();
    await audit(env, request, "patient", me.id, "session_update", me.id);
    return { ok: true };
  }
  if (path === "/api/sessions" && method === "DELETE") {
    needRole(me, "patient");
    await env.DB.prepare("DELETE FROM sessions WHERE patient_id = ?").bind(me.id).run();
    await audit(env, request, "patient", me.id, "sessions_clear", me.id);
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
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: Object.assign({
    "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  }, cors) });
  if (!okOrigin) return json(403, { error: "Origin not allowed" });
  if (!env.DB) return json(503, { error: "The accounts database is not set up yet." });
  try {
    return json(200, await route(request, env, path, new URL(request.url)));
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "Something went wrong on the server." });
  }
}
