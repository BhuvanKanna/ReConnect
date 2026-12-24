// Plays the eye movement exercises (js/games/eyes.js) in Node with a pretend camera: the pretend eyes look where
// a patient would (each calibration dot, then each target after a set delay), and the eye readings are made from
// that point by a fixed rule plus noise. Checks the camera question, calibration, scoring, the saved summary,
// play without a camera, and that the camera is turned off at the end.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

let clock = 0;
Object.defineProperty(globalThis, "performance", { value: { now: () => clock * 1000 }, configurable: true, writable: true });

function load() {
  for (const f of ["../js/eyemath.js", "../js/games/eyes.js"]) delete require.cache[path.resolve(__dirname, f)];
  const defs = {};
  const T = { ink: "#000000", go: "#00aa00", accent: "#3366ff", surface: "#ffffff", muted: "#777777", warn: "#ff9900", body: "sans", mono: "mono", display: "sans" };
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const RC = {
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)), TAU: Math.PI * 2, T, alpha: (c) => c, txt() {}, rr() {}, fmtTime: (s) => `${s}s`,
    register(d) { defs[d.id] = d; },
    kit: {
      base: (S, goal) => ({ S, events: [], done: false, _reps: 0, reps() { return this._reps; }, goal() { return goal; } }),
      bg() {}, dots() {}, rand: (a, b) => a + (b - a) * rnd(), pick: (a) => a[Math.floor(rnd() * a.length)],
      shuffle: (a) => a.slice().sort(() => rnd() - 0.5), inRect: (x, y, r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h, defineArt() {},
    },
  };
  globalThis.window = { RC };
  RC.EyeMath = require("../js/eyemath.js");
  require("../js/games/eyes.js");
  return { RC, defs };
}

// A canvas context that accepts every drawing call.
const ctx = new Proxy({}, { get: (_, k) => (k === "canvas" ? {} : () => {}), set: () => true });

// The pretend camera. look() says where the eyes are on the stage (0 to 1); readings follow that point.
function fakeEyes(RC, { fail = null, noise = 0.0015 } = {}) {
  const M = RC.EyeMath;
  let listeners = [], map = null, running = false, at = { x: 0.5, y: 0.5 }, n = 0;
  const f = (p) => { n++; const j = () => noise * Math.sin(n * 12.9898 + p.x * 78.233); return [0.5 + 0.1 * (p.x - 0.5) + j(), 0.05 * (p.y - 0.5) + j(), 0.01 * (p.x - 0.5), 0]; };
  const E = {
    video: null, last: null, starts: 0,
    supported: () => true,
    async start() { E.starts++; if (fail) { const e = new Error(fail); e.code = fail; throw e; } running = true; },
    stop() { running = false; },
    get running() { return running; },
    onSample(fn) { listeners.push(fn); return () => { listeners = listeners.filter((x) => x !== fn); }; },
    setMap(m) { map = m; },
    seesFace: () => running,
    raw: () => (map && E._f ? M.predict(map, E._f) : null),
    gaze: () => E.raw(),
    look(p) { at = p; },
    tick() {
      if (!running) return;
      E._f = f(at);
      E.last = { t: clock, f: E._f, open: 0.3, blink: false, face: { x: 0.5, y: 0.5, w: 0.3 } };
      for (const fn of listeners) fn(E.last);
    },
  };
  RC.EyeTrack = E;
  return E;
}

const W = 1200, H = 700, DT = 1 / 30;
// One frame: eyes look, the camera reads, the game updates and draws (draw sets the stage size the game uses).
function step(G, E, look) {
  clock += DT;
  if (E && look) { const p = look(); if (p) E.look({ x: p.x / W, y: p.y / H }); }
  if (E) E.tick();
  G.update(DT, {}); G.draw(ctx, W, H, {}, clock);
}
const flush = () => new Promise((r) => setImmediate(r));

test("Quick Looks with the camera: asks first, calibrates, measures each eye jump", async () => {
  const { RC, defs } = load(), E = fakeEyes(RC);
  const G = defs.saccades.make({ reps: 6, level: 2, amp: 30 });
  G.draw(ctx, W, H, {}, 0);
  assert.equal(G.status().title, "Use the camera to follow your eyes?");
  assert.equal(E.starts, 0, "the camera waits for the patient's choice");
  G.key("1"); await flush();
  assert.equal(E.running, true);
  let onset = null, seen = null;
  const look = () => {
    const eye = G.eye.debug();
    if (eye.phase === "calib") return eye.dot;
    const d = G.debug();
    if (d.phase === "target") { const id = `${d.target.x},${d.target.y},${d.letter}`; if (seen !== id) { seen = id; onset = clock; } return clock - onset > 0.2 ? d.target : { x: W / 2, y: 150 + (H - 200) / 2 }; }
    return { x: W / 2, y: 150 + (H - 200) / 2 };
  };
  for (let i = 0; i < 30 * 60 && !G.done; i++) {
    step(G, E, look);
    const d = G.debug();
    if (d.phase === "ask") G.key(String(d.opts.indexOf(d.letter) + 1));
  }
  assert.ok(G.done, "finished");
  assert.equal(E.running, false, "camera off at the end");
  const s = G.eyeSummary();
  assert.equal(s.tracked, true); assert.ok(s.calError < 0.05, `calibration miss ${s.calError}`);
  assert.equal(s.letters.right, 6);
  assert.ok(s.ok >= 5, `jumps measured: ${s.ok}`);
  assert.ok(Math.abs(s.latency - 0.2) < 0.07, `start time ${s.latency}`);
  assert.ok(s.gain > 0.8 && s.gain < 1.2, `jump size ${s.gain}`);
  const rows = Object.fromEntries(G.stats());
  assert.match(rows["Eye tracking"], /^On/);
  assert.ok(rows["Time to start the jump"].endsWith("ms"));
});

test("Quick Looks without a camera: letters still score, nothing about eyes is claimed", async () => {
  const { RC, defs } = load(), E = fakeEyes(RC, { fail: "denied" });
  const G = defs.saccades.make({ reps: 4, level: 1 });
  G.draw(ctx, W, H, {}, 0); G.key("1"); await flush();
  assert.equal(G.eye.phase, "off");
  assert.match(G.status().title, /without eye tracking/);
  for (let i = 0; i < 30 * 40 && !G.done; i++) { step(G, null); const d = G.debug(); if (d.phase === "ask") G.key("1"); }
  assert.ok(G.done);
  const s = G.eyeSummary();
  assert.equal(s.tracked, false); assert.equal(s.reason, "denied"); assert.equal(s.latency, undefined);
  assert.equal(s.letters.right + s.letters.wrong, 4);
  assert.match(Object.fromEntries(G.stats())["Eye tracking"], /^Off: The camera wasn't allowed/);
});

test("Follow the Dot with the camera: lag and time on the dot from a patient who follows a little late", async () => {
  const { RC, defs } = load(), E = fakeEyes(RC);
  const G = defs.pursuits.make({ reps: 2, level: 1 });
  G.draw(ctx, W, H, {}, 0); G.key("1"); await flush();
  const hist = [];
  const look = () => {
    const eye = G.eye.debug(); if (eye.phase === "calib") return eye.dot;
    const d = G.debug(); hist.push({ t: clock, p: d.dot });
    const back = hist.find((h) => h.t >= clock - 0.1) || hist[0]; // eyes run 0.1 s behind the dot
    return back.p;
  };
  let wasGreen = false;
  for (let i = 0; i < 30 * 80 && !G.done; i++) {
    step(G, E, look);
    const d = G.debug(); if (d.green && !wasGreen) G.key(" "); wasGreen = d.green;
  }
  assert.ok(G.done);
  const s = G.eyeSummary();
  assert.equal(s.tracked, true); assert.equal(s.rounds, 2);
  assert.ok(s.onTarget > 0.85, `on the dot ${s.onTarget}`);
  assert.ok(Math.abs(s.lag - 0.1) < 0.06, `lag ${s.lag}`);
  assert.ok(s.gain > 0.85 && s.gain < 1.15, `gain ${s.gain}`);
  assert.ok(s.flashes.shown > 0 && s.flashes.caught === s.flashes.shown, `flashes ${JSON.stringify(s.flashes)}`);
});

test("Follow the Dot: choosing no camera never starts it; closing mid-way turns it off", async () => {
  const { RC, defs } = load(), E = fakeEyes(RC);
  const G = defs.pursuits.make({ reps: 1, level: 3 });
  G.draw(ctx, W, H, {}, 0); G.key("2"); await flush();
  assert.equal(E.starts, 0);
  for (let i = 0; i < 30 * 25 && !G.done; i++) step(G, null);
  assert.ok(G.done);
  const H2 = defs.pursuits.make({ reps: 3, level: 2 });
  H2.draw(ctx, W, H, {}, 0); H2.key("1"); await flush();
  assert.equal(E.running, true);
  H2.dispose();
  assert.equal(E.running, false);
});

test("Lost face: the exercise waits, then carries on without the camera", async () => {
  const { RC, defs } = load(), E = fakeEyes(RC);
  const G = defs.pursuits.make({ reps: 2, level: 1 });
  G.draw(ctx, W, H, {}, 0); G.key("1"); await flush();
  for (let i = 0; i < 30 * 40 && G.eye.phase !== "on"; i++) step(G, E, () => G.eye.debug().dot);
  assert.equal(G.eye.phase, "on");
  E.seesFace = () => false;
  for (let i = 0; i < 30 * 2; i++) step(G, null);
  assert.equal(G.status().title, "Look at the screen");
  for (let i = 0; i < 30 * 8; i++) step(G, null);
  assert.equal(G.eye.phase, "off"); assert.equal(G.eye.reason, "lost");
  for (let i = 0; i < 30 * 60 && !G.done; i++) step(G, null);
  assert.ok(G.done, "finishes without the camera");
  assert.match(Object.fromEntries(G.stats())["Eye tracking"], /^Stopped partway/);
});

test("Quick Looks finds the missed area and sends more targets there", async () => {
  const { defs } = load(), G = defs.saccades.make({ reps: 30, level: 2 });
  G.draw(ctx, W, H, {}, 0); G.key("2"); await flush(); // no camera
  const seen = [];
  for (let i = 0; i < 30 * 200 && !G.done; i++) {
    step(G, null); const d = G.debug();
    if (d.phase === "ask") {
      const lowerRight = d.target.x > W / 2 + 50 && d.target.y > 150 + (H - 200) / 2 + 30;
      seen.push(lowerRight);
      G.key(String((d.opts.indexOf(d.letter) + (lowerRight ? 1 : 0)) % 3 + 1)); // misses everything at the lower right
    }
  }
  assert.ok(G.done);
  const later = seen.slice(8), share = later.filter(Boolean).length / later.length;
  assert.ok(share > 0.3, `lower right after the map: ${share}`);
  assert.match(Object.fromEntries(G.stats())["Missed most"], /^lower right/);
  assert.ok(G.eyeSummary().field.dr.missed >= 3);
});
