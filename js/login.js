// Sign-in screen (#vLogin): choose Patient or Provider, then sign in or create an account.
// Cloud mode (RC.cloud.on, the accounts server is set in js/config.js): patients use a username and
// password, providers an email and password, and the account works on any device. New accounts join a
// facility with its code. With MEND_GOOGLE_CLIENT_ID set, both can also "Continue with Google".
// Local mode (no server): patients pick their name from the list (no password) and providers use an
// email and password kept in this browser only, so it keeps the portals apart but is not real security.
(() => {
"use strict";
const RC = window.RC;
const { $, esc } = RC;
const db = () => RC.db;
const UI = { step: "choose", error: "", busy: false, google: null };
const cloud = () => RC.cloud && RC.cloud.on;
const gId = () => String(window.MEND_GOOGLE_CLIENT_ID || "");
const gOn = () => cloud() && !!gId();
const normCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Facility join code field for sign-up forms; typing a full code shows the facility's name.
const codeField = () => `<label for="lfCode">Facility code</label>
  <input id="lfCode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" maxlength="12" required>
  <span class="login-hint" id="lfName" aria-live="polite">Your clinic or therapist gives you this code.</span>`;
let codeTimer = null;
function checkCode() {
  clearTimeout(codeTimer);
  const el = $("lfName"), c = normCode($("lfCode").value);
  el.classList.remove("ok", "bad");
  if (c.length !== 8) { el.textContent = "Your clinic or therapist gives you this code."; return; }
  codeTimer = setTimeout(async () => {
    try { const name = await RC.cloud.facility(c); if (normCode($("lfCode") && $("lfCode").value) === c) { el.textContent = "Joining: " + name; el.classList.add("ok"); } }
    catch (e) { if ($("lfName")) { el.textContent = e.message; el.classList.add("bad"); } }
  }, 250);
}
const codeOk = () => normCode($("lfCode").value).length === 8;

// ---------------------------------------------------------------- Continue with Google
let gsi = null, gReady = false;
function loadGsi() {
  if (!gsi) gsi = new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = ok; s.onerror = () => { gsi = null; no(new Error("load")); };
    document.head.appendChild(s);
  });
  return gsi;
}
const gBlock = () => (gOn() ? '<div class="login-or" aria-hidden="true"><span>or</span></div><div class="login-google" id="gBtn"></div>' : "");
async function drawGoogle() {
  if (!$("gBtn")) return;
  try { await loadGsi(); } catch (_) { if ($("gBtn")) $("gBtn").innerHTML = '<p class="note">Google sign-in couldn\'t load. Use the form above, or try again later.</p>'; return; }
  const el = $("gBtn"), g = window.google && window.google.accounts && window.google.accounts.id;
  if (!el || !g) return;
  if (!gReady) { g.initialize({ client_id: gId(), callback: onGoogle, ux_mode: "popup", auto_select: false, cancel_on_tap_outside: true }); gReady = true; }
  g.renderButton(el, { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 300, logo_alignment: "center" });
}
async function onGoogle(resp) {
  if (UI.busy || !resp || !resp.credential) return;
  const role = UI.step.startsWith("provider") ? "provider" : "patient";
  UI.busy = true;
  try {
    const r = await RC.cloud.google(role, resp.credential);
    if (r) { UI.google = { role, credential: resp.credential, name: r.name || "", email: r.email || "" }; go("googleNew"); }
    else enter(null);
  } catch (e) { fail(e.message || "Google sign-in didn't work. Please try again."); }
  finally { UI.busy = false; }
}

// Salted password hash: PBKDF2 where the browser offers it (https and localhost), else a plain
// string hash so the page still works when opened from a file.
async function hashPass(pass, salt) {
  const c = window.crypto && window.crypto.subtle;
  if (c) {
    const key = await c.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
    const bits = await c.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
    return "pbkdf2:" + Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 2166136261; for (const ch of salt + ":" + pass) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return "fnv:" + (h >>> 0).toString(16);
}
const newSalt = () => Array.from((window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(12)) : Array.from({ length: 12 }, () => Math.random() * 256 | 0), (b) => b.toString(16).padStart(2, "0")).join("");

const back = '<button class="login-back" type="button" data-step="choose">‹ Back</button>';
const err = () => `<p class="login-err" id="loginErr" role="alert"${UI.error ? "" : " hidden"}>${esc(UI.error)}</p>`;

function view() {
  if (cloud() && UI.step === "patient") {
    return `${back}<h1>Patient sign in</h1>
      <form class="login-form" id="loginPatient">
        <label for="lpUser">Username</label><input id="lpUser" autocomplete="username" autocapitalize="none" spellcheck="false" required>
        <label for="lpPass">Password</label><input id="lpPass" type="password" autocomplete="current-password" required>
        ${err()}<button class="btn login-wide" type="submit">Sign in</button>
      </form>
      ${gBlock()}
      <p class="login-alt">New here? <button class="linkbtn" type="button" data-step="patientNew">Create your account</button></p>
      <p class="note">Forgot your password? Ask your therapist to set a new one.</p>`;
  }
  if (cloud() && UI.step === "patientNew") {
    return `<button class="login-back" type="button" data-step="patient">‹ Back</button><h1>Create your account</h1>
      <form class="login-form" id="loginPatientNew">
        <label for="lpName">Your name</label><input id="lpName" autocomplete="name" required>
        <label for="lpUser">Pick a username</label><input id="lpUser" autocomplete="username" autocapitalize="none" spellcheck="false" required>
        <span class="login-hint">3 or more letters or numbers, like maria.g</span>
        <label for="lpPass">Pick a password (at least 8 characters)</label><input id="lpPass" type="password" autocomplete="new-password" minlength="8" required>
        <label for="lpSide">Which side did the stroke affect?</label>
        <select id="lpSide"><option value="right">Right side</option><option value="left">Left side</option></select>
        ${codeField()}
        ${err()}<button class="btn login-wide" type="submit">Create account</button>
      </form>
      ${gBlock()}
      <p class="note">Write your username and password down somewhere safe. You'll use them to sign in on any computer.</p>`;
  }
  if (cloud() && UI.step === "googleNew" && UI.google) {
    const G = UI.google, pt = G.role === "patient";
    return `<button class="login-back" type="button" data-step="${pt ? "patient" : "provider"}">‹ Back</button><h1>Almost done</h1>
      <p class="muted">Signed in with Google${G.email ? ` as <b>${esc(G.email)}</b>` : ""}. One more step to make your ${pt ? "" : "provider "}account.</p>
      <form class="login-form" id="loginGoogleNew">
        ${pt ? `<label for="lgName">Your name</label><input id="lgName" autocomplete="name" value="${esc(G.name)}" required>
        <label for="lpSide">Which side did the stroke affect?</label>
        <select id="lpSide"><option value="right">Right side</option><option value="left">Left side</option></select>` : ""}
        ${codeField()}
        ${err()}<button class="btn login-wide" type="submit">Create account</button>
      </form>
      <p class="note">Next time, just tap Continue with Google.</p>`;
  }
  if (UI.step === "patient") {
    const list = db().patients();
    return `${back}<h1>Who's practising today?</h1>
      ${list.length ? `<p class="muted">Tap your name.</p><ul class="login-names" id="loginNames">${list.map((p) => `<li><button class="login-name" data-id="${esc(p.id)}">${esc(p.name)}</button></li>`).join("")}</ul>`
        : '<p class="muted">No patients yet. Create your account below, or ask your therapist to add you.</p>'}
      <button class="btn alt login-wide" type="button" data-step="patientNew">I'm new: create my account</button>`;
  }
  if (UI.step === "patientNew") {
    return `<button class="login-back" type="button" data-step="patient">‹ Back</button><h1>Create your account</h1>
      <form class="login-form" id="loginPatientNew">
        <label for="lpName">Your name</label><input id="lpName" autocomplete="name" required>
        <label for="lpSide">Which side did the stroke affect?</label>
        <select id="lpSide"><option value="right">Right side</option><option value="left">Left side</option></select>
        ${err()}<button class="btn login-wide" type="submit">Create account</button>
      </form>`;
  }
  if (UI.step === "provider") {
    return `${back}<h1>Provider sign in</h1>
      <form class="login-form" id="loginProvider">
        <label for="lvEmail">Email</label><input id="lvEmail" type="email" autocomplete="username" required>
        <label for="lvPass">Password</label><input id="lvPass" type="password" autocomplete="current-password" required>
        ${err()}<button class="btn login-wide" type="submit">Sign in</button>
      </form>
      ${gBlock()}
      <p class="login-alt">New to ReConnect? <button class="linkbtn" type="button" data-step="providerNew">Create a provider account</button></p>`;
  }
  if (UI.step === "providerNew") {
    return `<button class="login-back" type="button" data-step="provider">‹ Back</button><h1>Create a provider account</h1>
      <form class="login-form" id="loginProviderNew">
        <label for="lnName">Name</label><input id="lnName" autocomplete="name" required>
        <label for="lnEmail">Email</label><input id="lnEmail" type="email" autocomplete="username" required>
        <label for="lnPass">Password (at least 8 characters)</label><input id="lnPass" type="password" autocomplete="new-password" minlength="8" required>
        ${cloud() ? codeField() : ""}
        ${err()}<button class="btn login-wide" type="submit">Create account</button>
      </form>
      ${gBlock()}
      <p class="login-alt">Already have an account? <button class="linkbtn" type="button" data-step="provider">Sign in</button></p>`;
  }
  return `<h1>Welcome to ReConnect</h1><p class="muted">Home stroke rehab with your phone as the controller. Who are you?</p>${err()}
    <div class="login-roles">
      <button class="login-role" id="loginAsPatient" data-step="patient"><b>I'm a patient</b><span>Do today's exercises</span></button>
      <button class="login-role" id="loginAsProvider" data-step="provider"><b>I'm a provider</b><span>Build plans and check progress</span></button>
    </div>
    <p class="note">${cloud() ? "Sign in on any computer to pick up where you left off." : "Accounts are saved in this browser only."} ReConnect is a research prototype, not a medical device.</p>`;
}

function render() {
  $("login").innerHTML = `<div class="login-card">${view()}</div>`;
  const first = $("login").querySelector("input, .login-name, .login-role");
  if (first && UI.step !== "choose") first.focus();
  if ($("lfCode")) $("lfCode").addEventListener("input", checkCode);
  if ($("gBtn")) drawGoogle();
}
function go(step) { UI.step = step; UI.error = ""; render(); }
function fail(msg) { UI.error = msg; const e = $("loginErr"); if (e) { e.textContent = msg; e.hidden = false; } }
function enter(sess) { if (sess) db().signIn(sess); UI.step = "choose"; UI.error = ""; RC.goHome(); }
// Cloud mode: run a server call with the submit button disabled, then open the portal or show the error.
async function remote(form, fn) {
  if (UI.busy) return;
  const btn = form.querySelector("button[type=submit]"), label = btn.textContent;
  UI.busy = true; btn.disabled = true; btn.textContent = "One moment…";
  try { await fn(); enter(null); }
  catch (e) { fail(e.message || "Something went wrong. Please try again."); }
  finally { UI.busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}
const USERNAME = /^[a-z0-9._-]{3,30}$/;

$("login").addEventListener("click", (e) => {
  const step = e.target.closest("[data-step]");
  if (step) { go(step.dataset.step); return; }
  const name = e.target.closest(".login-name[data-id]");
  if (name) enter({ role: "patient", patientId: name.dataset.id });
});
$("login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = e.target.id;
  if (cloud()) {
    const C = RC.cloud, form = e.target;
    if (id === "loginPatient") return remote(form, () => C.signIn("patient", $("lpUser").value, $("lpPass").value));
    if (id === "loginProvider") return remote(form, () => C.signIn("provider", $("lvEmail").value, $("lvPass").value));
    if (id === "loginPatientNew") {
      const name = $("lpName").value.trim(), username = $("lpUser").value.trim().toLowerCase(), password = $("lpPass").value;
      if (!name) return fail("Please type your name.");
      if (!USERNAME.test(username)) return fail("Usernames are 3 to 30 letters or numbers (dots, dashes and underscores are fine too).");
      if (password.length < 8) return fail("Use a password of at least 8 characters.");
      if (!codeOk()) return fail("Type the 8-character facility code from your clinic or therapist.");
      return remote(form, () => C.signUp("patient", { name, username, password, side: $("lpSide").value, code: normCode($("lfCode").value) }));
    }
    if (id === "loginProviderNew") {
      const name = $("lnName").value.trim(), email = $("lnEmail").value.trim(), password = $("lnPass").value;
      if (!name || !email) return fail("Please fill in your name and email.");
      if (password.length < 8) return fail("Use a password of at least 8 characters.");
      if (!codeOk()) return fail("Type the 8-character facility code you were given.");
      return remote(form, () => C.signUp("provider", { name, email, password, code: normCode($("lfCode").value) }));
    }
    if (id === "loginGoogleNew" && UI.google) {
      const G = UI.google, pt = G.role === "patient";
      if (pt && !$("lgName").value.trim()) return fail("Please type your name.");
      if (!codeOk()) return fail("Type the 8-character facility code from your clinic or therapist.");
      const extra = { code: normCode($("lfCode").value) };
      if (pt) Object.assign(extra, { name: $("lgName").value.trim(), side: $("lpSide").value });
      return remote(form, async () => { if (await C.google(G.role, G.credential, extra)) throw new Error("Something went wrong. Please try again."); UI.google = null; });
    }
    return;
  }
  if (id === "loginPatientNew") {
    const name = $("lpName").value.trim();
    if (!name) return fail("Please type your name.");
    const p = db().createPatient({ name, side: $("lpSide").value });
    enter({ role: "patient", patientId: p.id });
  } else if (id === "loginProvider") {
    const p = db().findProvider($("lvEmail").value);
    if (!p || (await hashPass($("lvPass").value, p.salt)) !== p.passHash) return fail("That email and password don't match an account in this browser.");
    enter({ role: "provider", providerId: p.id });
  } else if (id === "loginProviderNew") {
    const name = $("lnName").value.trim(), email = $("lnEmail").value.trim(), pass = $("lnPass").value;
    if (!name || !email) return fail("Please fill in your name and email.");
    if (pass.length < 8) return fail("Use a password of at least 8 characters.");
    if (db().findProvider(email)) return fail("There is already an account with that email. Sign in instead.");
    const salt = newSalt();
    const p = db().createProvider({ name, email, salt, passHash: await hashPass(pass, salt) });
    enter({ role: "provider", providerId: p.id });
  }
});

RC.login = { render, reset: (msg) => { UI.step = msg ? UI.step : "choose"; UI.error = msg || ""; }, ui: UI };
})();
