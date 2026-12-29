// mobile/www is built right: the app's scripts all load through native/boot.js, in the website's order,
// with the token store right after core.js, under a Content-Security-Policy, and without the
// computer-only models. Also checks the token store and the read-aloud and keep-awake stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build, rewriteApp, CSP } from "../scripts/build-www.mjs";

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), "..");
const WWW = join(MOBILE, "www");
const ROOT = join(MOBILE, "..");

test("www has the app, every script, and no computer-only models", () => {
  const { list } = build();
  const page = readFileSync(join(WWW, "app.html"), "utf8");
  assert.equal((page.match(/<script\b/g) || []).length, 2, "only capacitor.js and boot.js are script tags");
  assert.ok(page.includes(`content="${CSP}"`));
  assert.ok(/connect-src 'self' https:\/\/api\.reconnectrehab\.app/.test(CSP));
  assert.ok(!/unsafe-inline/.test(CSP.split(";").find((d) => d.trim().startsWith("script-src"))));
  const site = [...readFileSync(join(ROOT, "app.html"), "utf8").matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(list.filter((s) => !s.startsWith("native/")), site, "same scripts, same order as the website");
  assert.equal(list[0], "native/shims.js");
  assert.equal(list[list.indexOf("js/core.js") + 1], "native/store.js");
  for (const s of list) assert.ok(existsSync(join(WWW, s.split("?")[0])), s);
  const boot = readFileSync(join(WWW, "native/boot.js"), "utf8");
  assert.ok(boot.includes(JSON.stringify(list)));
  for (const gone of ["vendor/mediapipe/pose_landmarker_heavy.task", "vendor/rtmpose", "vendor/ort"]) assert.ok(!existsSync(join(WWW, gone)), gone);
  for (const kept of ["vendor/mediapipe/pose_landmarker_full.task", "vendor/mediapipe/hand_landmarker.task", "vendor/mediapipe/face_landmarker.task", "vendor/three/three.module.min.js", "native/capacitor.js", "index.html"]) assert.ok(existsSync(join(WWW, kept)), kept);
  assert.ok(!existsSync(join(WWW, "relay")) && !existsSync(join(WWW, "tests")) && !existsSync(join(WWW, "site")));
});

test("an inline script in app.html is refused (the policy would block it)", () => {
  assert.throws(() => rewriteApp('<meta charset="utf-8"><script src="js/core.js"></script><script>alert(1)</script>'), /inline/);
});

// A tiny page: localStorage, Capacitor with fake plugins, then boot.js, the app's core.js and store.js.
function sandbox({ keychain = {}, local = {}, platform = "ios", tts = null } = {}) {
  const calls = [];
  const ls = new Map(Object.entries(local));
  const localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  const plugins = {
    SecureStorage: {
      internalGetItem: async ({ prefixedKey }) => ({ data: keychain[prefixedKey] ?? null }),
      internalSetItem: async (o) => { calls.push(["set", o]); keychain[o.prefixedKey] = o.data; return {}; },
      internalRemoveItem: async (o) => { calls.push(["remove", o]); delete keychain[o.prefixedKey]; return { success: true }; },
    },
    TextToSpeech: tts || { speak: async (o) => { calls.push(["speak", o.text]); }, stop: async () => { calls.push(["stop"]); } },
    KeepAwake: { keepAwake: async () => { calls.push(["awake"]); }, allowSleep: async () => { calls.push(["sleep"]); } },
  };
  const added = [];
  const doc = {
    readyState: "complete", head: { appendChild: (s) => added.push(s.src) },
    documentElement: { classList: { add() {}, toggle() {} } },
    createElement: () => ({}), addEventListener() {},
  };
  const window = { localStorage, document: doc, console, setTimeout, Promise, JSON };
  window.window = window;
  window.navigator = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform };
  window.capacitorExports = { registerPlugin: (n) => plugins[n] };
  const ctx = vm.createContext(Object.assign(window, { matchMedia: null, getComputedStyle: () => ({ getPropertyValue: () => "" }), MutationObserver: class { observe() {} } }));
  return { ctx, calls, keychain, ls, added, run: (file, src) => vm.runInContext(src ?? readFileSync(file, "utf8"), ctx, { filename: file }) };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test("the sign-in token lives in secure storage, never in localStorage", async () => {
  build();
  const sb = sandbox({ keychain: { "reconnect_mend.token": JSON.stringify("tok-1") }, local: { "mend.token": JSON.stringify("old") } });
  sb.run(join(WWW, "native/boot.js"));
  await tick();
  assert.ok(sb.added.length > 50, "scripts are loaded once the token is read");
  assert.equal(sb.ls.has("mend.token"), false, "a stray localStorage copy is removed");
  assert.equal(sb.ls.get("mend.cam.model"), JSON.stringify("full"));
  sb.run(join(ROOT, "js/core.js"));
  sb.run(join(WWW, "native/store.js"));
  const store = sb.ctx.RC.store;
  assert.equal(store.get("mend.token", null), "tok-1", "keychain copy wins");
  store.set("mend.token", "tok-2");
  await tick();
  assert.equal(sb.keychain["reconnect_mend.token"], JSON.stringify("tok-2"));
  assert.equal(sb.ls.has("mend.token"), false);
  const set = sb.calls.find((c) => c[0] === "set");
  assert.equal(set[1].access, 1, "Keychain: this device only, when unlocked");
  assert.equal(set[1].sync, false, "never synced to iCloud Keychain");
  store.set("mend.token", null);
  await tick();
  assert.equal(store.get("mend.token", "none"), "none");
  assert.equal("reconnect_mend.token" in sb.keychain, false, "signing out deletes it");
  store.set("mend.settings", { a: 1 });
  assert.equal(sb.ls.get("mend.settings"), JSON.stringify({ a: 1 }), "other keys stay in localStorage");
});

test("a token left in localStorage by an earlier build moves into secure storage", async () => {
  build();
  const sb = sandbox({ local: { "mend.token": JSON.stringify("legacy") } });
  sb.run(join(WWW, "native/boot.js"));
  await tick();
  assert.equal(sb.keychain["reconnect_mend.token"], JSON.stringify("legacy"));
  assert.equal(sb.ls.has("mend.token"), false);
});

test("Android: read aloud goes through the phone's text-to-speech; keep-awake through the plugin", async () => {
  build();
  const sb = sandbox({ platform: "android" });
  sb.run(join(WWW, "native/boot.js"));
  sb.run(join(WWW, "native/shims.js"));
  const { speechSynthesis, SpeechSynthesisUtterance } = sb.ctx;
  let ended = 0, errored = 0;
  const u = new SpeechSynthesisUtterance("Lift your arm");
  u.onend = () => ended++;
  speechSynthesis.speak(u);
  await tick();
  assert.deepEqual(sb.calls.filter((c) => c[0] === "speak"), [["speak", "Lift your arm"]]);
  assert.equal(ended, 1);
  const v = new SpeechSynthesisUtterance("Stop me");
  v.onerror = () => errored++;
  speechSynthesis.cancel();
  speechSynthesis.speak(v);
  speechSynthesis.cancel();
  await tick();
  assert.equal(errored, 1, "a cancelled utterance reports an error, as in a browser");
  assert.equal(speechSynthesis.speaking, false);
  const lock = await sb.ctx.navigator.wakeLock.request("screen");
  let released = 0;
  lock.addEventListener("release", () => released++);
  await lock.release();
  assert.equal(released, 1);
  assert.deepEqual(sb.calls.filter((c) => c[0] === "awake" || c[0] === "sleep").map((c) => c[0]), ["awake", "sleep"]);
});

test("a stopped request that never settles doesn't block the next one", async () => {
  build();
  const said = [];
  let first = true;
  const sb = sandbox({ platform: "android", tts: { speak: (o) => { said.push(o.text); if (first) { first = false; return new Promise(() => {}); } return Promise.resolve(); }, stop: async () => {} } });
  sb.run(join(WWW, "native/boot.js"));
  sb.run(join(WWW, "native/shims.js"));
  const { speechSynthesis, SpeechSynthesisUtterance } = sb.ctx;
  speechSynthesis.speak(new SpeechSynthesisUtterance("one"));
  await tick();
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance("two"));
  await tick();
  assert.deepEqual(said, ["one", "two"]);
});
