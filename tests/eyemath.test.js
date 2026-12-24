// Unit tests for js/eyemath.js (run: node --test "tests/*.test.js").
// Synthetic faces with the iris placed at a known spot, and synthetic gaze traces with known timing.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../js/eyemath.js");

const near = (a, b, tol) => assert.ok(a != null && Math.abs(a - b) <= tol, `${a} vs ${b} (±${tol})`);

// A face looking at the camera: 478 points, eyes 0.08 wide, the iris at share `u` across each eye and `v` (of the
// eye's width) below the corner line; lids `open` apart. The nose can be turned by `turn` (share of face width).
function face({ u = 0.5, v = 0, open = 0.3, turn = 0 } = {}) {
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const eye = (cx, cy, [a, b, up, lo, ir], w = 0.08) => {
    lm[a] = { x: cx - w / 2, y: cy }; lm[b] = { x: cx + w / 2, y: cy };
    lm[up] = { x: cx, y: cy - (open * w) / 2 }; lm[lo] = { x: cx, y: cy + (open * w) / 2 };
    lm[ir] = { x: cx - w / 2 + u * w, y: cy + v * w };
  };
  eye(0.42, 0.45, M.EYES[0]); eye(0.58, 0.45, M.EYES[1]);
  lm[234] = { x: 0.32, y: 0.5 }; lm[454] = { x: 0.68, y: 0.5 }; lm[10] = { x: 0.5, y: 0.3 }; lm[152] = { x: 0.5, y: 0.75 };
  lm[1] = { x: 0.5 + turn * 0.36, y: 0.55 };
  return lm;
}

test("features: iris position between the corners, above/below, lid gap", () => {
  const a = M.features(face({ u: 0.5 }), 1), b = M.features(face({ u: 0.6, v: 0.05 }), 1);
  near(a.f[0], 0.5, 1e-9); near(a.f[1], 0, 1e-9); near(a.open, 0.3, 1e-9);
  near(b.f[0], 0.6, 1e-9); near(b.f[1], 0.05, 1e-9);
  near(M.features(face({ turn: 0.1 }), 1).f[2], 0.1, 1e-9);
  assert.equal(M.features(face().slice(0, 470), 1), null, "no iris points: no reading");
});

test("blink: a lid gap well under the patient's own open eye", () => {
  assert.equal(M.isBlink(0.28, 0.3), false);
  assert.equal(M.isBlink(0.1, 0.3), true);
  assert.equal(M.isBlink(0.1, null), true);
});

// Gaze numbers made from a stage point by a known straight-line rule, plus noise.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const toF = (x, y, noise = 0) => [0.5 + 0.12 * (x - 0.5) + noise * gauss(), 0.06 * (y - 0.5) + noise * gauss(), 0.02 * (x - 0.5), 0.01 * (y - 0.5)];
const DOTS = [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95], [0.5, 0.05], [0.95, 0.5], [0.5, 0.95], [0.05, 0.5]];

test("fit and predict recover the stage point", () => {
  const samples = []; DOTS.forEach(([x, y], dot) => { for (let k = 0; k < 20; k++) samples.push({ f: toF(x, y), x, y, dot }); });
  const map = M.fit(samples, 1e-6);
  for (const [x, y] of [[0.3, 0.7], [0.8, 0.2]]) { const p = M.predict(map, toF(x, y)); near(p.x, x, 0.01); near(p.y, y, 0.01); }
});

test("calibrate: small miss with little noise, bigger miss with more", () => {
  const make = (noise) => { const s = []; DOTS.forEach(([x, y], dot) => { for (let k = 0; k < 20; k++) s.push({ f: toF(x, y, noise), x, y, dot }); }); return s; };
  const good = M.calibrate(make(0.002), 16 / 9), bad = M.calibrate(make(0.02), 16 / 9);
  assert.ok(good.error < 0.05, `good calibration misses by ${good.error}`);
  assert.ok(bad.error > good.error, "more noise, bigger miss");
  assert.equal(good.perDot.length, DOTS.length);
});

test("1-euro filter: steady when still, follows a jump", () => {
  const f = M.OneEuro(1.0, 4); let y = 0;
  for (let i = 0; i < 30; i++) y = f.filter(0.5 + (i % 2 ? 0.01 : -0.01), i / 30);
  near(y, 0.5, 0.006);
  for (let i = 30; i < 45; i++) y = f.filter(0.9, i / 30);
  near(y, 0.9, 0.03);
});

// A gaze trace at 30 readings a second: still at the centre, then a jump of `amp` (share of the way) at `at` s.
function trace({ at = 0.22, amp = 1, dir = 1, start = 0.5, to = 0.8, noise = 0.004, T = 1.2 } = {}) {
  const out = [];
  for (let t = -0.4; t <= T; t += 1 / 30) {
    const u = t < at ? 0 : Math.min(1, (t - at) / 0.05);
    out.push({ t, x: start + dir * (to - start) * amp * u + noise * gauss(), y: 0.3 + noise * gauss() });
  }
  return out;
}

test("saccade: start time and size of a jump to the target", () => {
  const r = M.saccade(trace({ at: 0.22 }), 0, { x: 0.5, y: 0.3 }, { x: 0.8, y: 0.3 });
  assert.equal(r.result, "ok"); near(r.latency, 0.22, 0.04); near(r.gain, 1, 0.08);
  const short = M.saccade(trace({ at: 0.3, amp: 0.7 }), 0, { x: 0.5, y: 0.3 }, { x: 0.8, y: 0.3 });
  near(short.gain, 0.7, 0.08);
  // a steady calibration offset changes nothing
  const off = trace({ at: 0.22 }).map((s) => Object.assign({}, s, { x: s.x + 0.1 }));
  near(M.saccade(off, 0, { x: 0.5, y: 0.3 }, { x: 0.8, y: 0.3 }).latency, 0.22, 0.04);
});

test("saccade: wrong way, too early, no jump, no data", () => {
  const from = { x: 0.5, y: 0.3 }, to = { x: 0.8, y: 0.3 };
  assert.equal(M.saccade(trace({ dir: -1 }), 0, from, to).result, "wrong");
  assert.equal(M.saccade(trace({ at: 0.03 }), 0, from, to).result, "early");
  assert.equal(M.saccade(trace({ amp: 0 }), 0, from, to).result, "none");
  assert.equal(M.saccade([], 0, from, to).result, "nodata");
});

test("pursuit: lag, gain and time on the dot", () => {
  const S = [], lag = 0.15;
  for (let t = 0; t <= 12; t += 1 / 30) {
    const tx = 0.5 + 0.35 * Math.sin((2 * Math.PI * t) / 4.5), gx0 = 0.5 + 0.8 * 0.35 * Math.sin((2 * Math.PI * (t - lag)) / 4.5);
    S.push({ t, tx, ty: 0.28, gx: gx0 + 0.05 + 0.005 * gauss(), gy: 0.28 + 0.005 * gauss() });
  }
  const r = M.pursuit(S);
  near(r.lag, lag, 0.04); near(r.gain, 0.8, 0.05);
  assert.ok(r.onTarget > 0.9, `on target ${r.onTarget}`);
  assert.ok(r.rawOnTarget <= r.onTarget, "the steady 0.05 offset is not held against the patient");
  assert.ok(r.jumpsPerS < 0.2, `no catch-up jumps in smooth following (${r.jumpsPerS})`);
});

test("pursuit: catch-up jumps are counted", () => {
  const S = [];
  for (let t = 0; t <= 10; t += 1 / 30) {
    const tx = 0.5 + 0.35 * Math.sin((2 * Math.PI * t) / 4.5);
    const step = Math.round(t * 2) / 2; // gaze stuck, then jumps every half second
    S.push({ t, tx, ty: 0.28, gx: 0.5 + 0.35 * Math.sin((2 * Math.PI * step) / 4.5), gy: 0.28 });
  }
  const r = M.pursuit(S);
  assert.ok(r.jumpsPerS > 0.8, `jumps a second ${r.jumpsPerS}`);
  assert.equal(M.pursuit(S.slice(0, 5)), null);
});

test("field map: every area once, then most targets go to the areas that were missed", () => {
  const order = M.REGIONS.map((r) => r.id), f = M.fieldNew();
  for (let k = 0; k < 8; k++) assert.equal(M.fieldPick(f, k, order, null, () => 0), order[k]);
  for (const id of order) f[id].shown = 1;
  f.dr.missed = 1; f.d.missed = 1;
  assert.deepEqual(M.fieldWeak(f).sort(), ["d", "dr"]);
  let toWeak = 0, seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 8; k < 208; k++) if (["d", "dr"].includes(M.fieldPick(f, k, order, null, rnd))) toWeak++;
  assert.ok(toWeak > 140, `${toWeak} of 200 to the missed areas`);
  // nothing missed: back to every area in turn
  assert.deepEqual(M.fieldWeak(M.fieldNew()), []);
  // the last session's misses count at half weight
  const prior = M.fieldNew(); prior.l.shown = 2; prior.l.missed = 2;
  assert.deepEqual(M.fieldWeak(M.fieldNew(), prior), ["l"]);
});
