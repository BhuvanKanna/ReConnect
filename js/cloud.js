// Accounts server client (cloud mode). When window.MEND_API_URL is set, sign-in goes through the
// server and this browser's storage becomes a cache of the signed-in account's data:
// - pull() downloads everything the account may see and replaces the cache (RC.db.load);
// - every save (plan, patient switches, session, how it felt, clear log) is applied locally at once
//   and queued in an outbox that is sent in order, so nothing is lost while offline.
// With no MEND_API_URL the app runs in local mode (accounts in this browser only; js/login.js).
(() => {
"use strict";
const RC = window.RC;
const { store } = RC;
const base = String(window.MEND_API_URL || "").replace(/\/+$/, "");
const on = !!base && /^https?:$/.test(location.protocol);
const TK = "mend.token", OUT = "mend.outbox";
const get = (k, d) => { try { const v = store.get(k, d); return v === undefined ? d : v; } catch (_) { return d; } };
const put = (k, v) => { try { store.set(k, v); } catch (_) {} };
const state = { syncing: false, offline: false, last: "", me: null };

class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function api(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  const token = get(TK, null);
  if (token) headers.Authorization = "Bearer " + token;
  let res;
  try { res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (_) { throw new ApiError(0, "Can't reach the ReConnect server. Check the internet connection and try again."); }
  let data = {}; try { data = await res.json(); } catch (_) {}
  if (!res.ok) throw new ApiError(res.status, data.error || "Something went wrong (" + res.status + ").");
  return data;
}

// The password never leaves the browser as typed: it is stretched (PBKDF2, 100,000 rounds) with a
// salt made from the role and login name, and the server hashes the result again.
async function stretch(role, login, password) {
  const c = window.crypto && window.crypto.subtle;
  if (!c) throw new ApiError(0, "This browser can't sign in securely here. Open ReConnect from its https address.");
  const key = await c.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new TextEncoder().encode("reconnect:" + role + ":" + String(login).trim().toLowerCase());
  const bits = await c.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- outbox
function queue(method, path, body) { const o = get(OUT, []); o.push({ method, path, body }); put(OUT, o); flush(); }
let flushing = null, retryMs = 2000, retryTimer = null;
// After a failed send, try again by itself: 2 s, 4 s, 8 s ... up to a minute.
function retryLater() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => { retryTimer = null; flush(); }, retryMs);
  retryMs = Math.min(60000, retryMs * 2);
}
function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    await null; // so the finally below runs after flushing is assigned, even with nothing to send
    try {
      for (;;) {
        const o = get(OUT, []);
        if (!o.length) { state.offline = false; retryMs = 2000; return true; }
        try { await api(o[0].method, o[0].path, o[0].body); }
        catch (e) {
          if (e.status === 0) { state.offline = true; retryLater(); return false; }
          if (e.status === 401) { expired(); return false; }
          console.warn("ReConnect: the server refused a change and it was dropped:", o[0].method, o[0].path, e.message);
        }
        const rest = get(OUT, []); rest.shift(); put(OUT, rest);
      }
    } finally { flushing = null; renderSync(); }
  })();
  return flushing;
}

// ---------------------------------------------------------------- pull
async function pull() {
  if (!get(TK, null)) return false;
  if (!(await flush())) return false; // keep local changes until they are on the server
  let data;
  try { data = await api("GET", "/api/data"); }
  catch (e) { if (e.status === 401) expired(); else state.offline = e.status === 0; renderSync(); return false; }
  state.offline = false;
  const me = data.me, db = RC.db;
  state.me = me;
  db.load({ patients: data.patients, plans: data.plans, sessions: data.sessions, providers: me.role === "provider" ? [{ id: me.id, name: me.name, email: me.email }] : [] });
  db.signIn(me.role === "provider" ? { role: "provider", providerId: me.id } : { role: "patient", patientId: me.id });
  const sig = JSON.stringify(data), changed = sig !== state.last;
  state.last = sig; renderSync();
  return changed;
}

// ---------------------------------------------------------------- sign in / up / out
async function start(token) { put(TK, token); put(OUT, []); state.last = ""; await pull(); }
async function signIn(role, login, password) {
  const r = await api("POST", "/api/login", { role, login, key: await stretch(role, login, password) });
  await start(r.token);
}
async function signUp(role, f) {
  const login = role === "provider" ? f.email : f.username;
  const r = await api("POST", "/api/signup", { role, code: f.code, name: f.name, email: f.email, username: f.username, side: f.side, key: await stretch(role, login, f.password) });
  await start(r.token);
}
// "Continue with Google": credential is the ID token from Google's button. A new account answers
// { needCode, name } until the facility code (and for patients the affected side) is sent with it.
async function google(role, credential, extra) {
  const r = await api("POST", "/api/google", Object.assign({ role, credential }, extra || {}));
  if (r.needCode) return r;
  await start(r.token);
  return null;
}
// The facility a typed join code belongs to (sign-up forms show it before the account is made).
async function facility(code) { return (await api("GET", "/api/facility?code=" + encodeURIComponent(code))).name; }
function forget() { put(TK, null); put(OUT, []); state.last = ""; state.me = null; RC.db.load({}); RC.db.signOut(); }
async function signOut() {
  await flush();
  const token = get(TK, null);
  forget();
  if (token) fetch(base + "/api/logout", { method: "POST", headers: { Authorization: "Bearer " + token } }).catch(() => {});
}
function expired() { forget(); if (RC.login) RC.login.reset("Your sign-in has expired. Please sign in again."); if (RC.goHome) RC.goHome(); }

// Provider actions that need the server's answer before the screen can change.
async function addPatient(f) { const r = await api("POST", "/api/patients", { name: f.name, username: f.username, side: f.side, key: await stretch("patient", f.username, f.password) }); await pull(); return r.id; }
async function setPassword(patient, password) { await api("POST", "/api/patients/" + encodeURIComponent(patient.id) + "/password", { key: await stretch("patient", patient.username, password) }); }

// ---------------------------------------------------------------- saves go to the server too
function wrap(db) {
  const orig = {};
  for (const k of ["savePlan", "savePatient", "addSession", "updateSession", "clearSessions"]) orig[k] = db[k];
  const role = () => db.role();
  const id = (x) => encodeURIComponent(x);
  db.savePlan = (p) => { orig.savePlan(p); if (role() === "provider") queue("PUT", "/api/plans/" + id(p.patientId), { plan: p }); };
  db.savePatient = (p) => { orig.savePatient(p); if (role() === "provider") queue("PUT", "/api/patients/" + id(p.id), { enabled: p.enabled || {} }); };
  db.addSession = (s) => { orig.addSession(s); if (role() === "patient") queue("POST", "/api/sessions", { session: s }); };
  db.updateSession = (pid, at, patch) => { const ok = orig.updateSession(pid, at, patch); if (ok && role() === "patient") queue("PATCH", "/api/sessions", { at, patch }); return ok; };
  db.clearSessions = (pid) => { orig.clearSessions(pid); if (role() === "patient") queue("DELETE", "/api/sessions", {}); };
}

// A small "Not saved yet" note in the header while changes wait for the connection.
function renderSync() {
  const el = document.getElementById("syncState");
  if (!el) return;
  const waiting = get(OUT, []).length;
  el.hidden = !on || !(state.offline || waiting);
  el.textContent = state.offline ? (waiting ? "Offline: changes will save when you're back online" : "Offline") : "Saving…";
}

// Refresh what's on screen when another device changed something (on focus and every minute),
// unless an exercise is running or the provider is typing.
async function refresh() {
  if (!on || !get(TK, null) || state.syncing) return;
  state.syncing = true;
  try {
    const changed = await pull();
    if (!changed) return;
    const $ = (x) => document.getElementById(x), typing = document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (RC.renderRole) RC.renderRole();
    if (!$("vLogin").hidden) RC.goHome();
    else if (!$("vProvider").hidden && !typing) RC.provider.render();
    else if (!$("vPatient").hidden) RC.patient.render();
    else if (!$("vMine").hidden) RC.patient.renderMine();
  } finally { state.syncing = false; }
}
function boot(db) {
  if (!on) return;
  wrap(db);
  if (!get(TK, null)) { db.load({}); db.signOut(); } // cloud mode: no token, no account (drops local-mode data)
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
}

RC.cloud = { on, base, api, pull, signIn, signUp, google, facility, signOut, addPatient, setPassword, boot, refresh, flush, state, ApiError };
})();
