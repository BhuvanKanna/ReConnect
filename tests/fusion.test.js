// Unit tests for js/fusion.js: two-camera calibration and fusion (run: node --test "tests/*.test.js")
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/fusion.js");
const B = require("../js/bodypose.js");

// Small deterministic RNG + Gaussian noise so the tests don't flake.
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }

// A standing person (metres, y down) with the left arm swung out in front by `reach` radians, so the arm
// moves in depth for camera A, which looks at the person from the front.
function person(reach = 0) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 1 }));
  const set = (i, x, y, z = 0) => (lm[i] = { x, y, z, v: 1 });
  set(0, 0, -0.65, 0); set(7, 0.08, -0.62, 0); set(8, -0.08, -0.62, 0);
  set(11, 0.2, -0.5); set(12, -0.2, -0.5); set(23, 0.12, 0); set(24, -0.12, 0);
  const ua = 0.3, fa = 0.28;
  set(13, 0.2, -0.5 + ua * Math.cos(reach), ua * Math.sin(reach));
  set(15, 0.2, -0.5 + (ua + fa) * Math.cos(reach), (ua + fa) * Math.sin(reach));
  set(19, 0.2, -0.5 + (ua + fa + 0.08) * Math.cos(reach), (ua + fa + 0.08) * Math.sin(reach));
  set(14, -0.2, -0.2); set(16, -0.2, 0.08); set(20, -0.2, 0.16);
  set(25, 0.12, 0.45); set(27, 0.12, 0.88); set(26, -0.12, 0.45); set(28, -0.12, 0.88);
  set(31, 0.12, 0.95, -0.12); set(32, -0.12, 0.95, -0.12); set(29, 0.12, 0.92, 0.04); set(30, -0.12, 0.92, 0.04);
  set(17, 0.2, -0.5 + (ua + fa + 0.06) * Math.cos(reach), (ua + fa + 0.06) * Math.sin(reach)); set(18, -0.2, 0.14); set(21, 0.2, -0.5 + (ua + fa + 0.05) * Math.cos(reach), (ua + fa + 0.05) * Math.sin(reach)); set(22, -0.2, 0.12);
  return lm;
}
// Rotate the person about the vertical (y) axis: how a camera 90 degrees around would see them.
function yaw(lm, deg) {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  return lm.map((p) => ({ x: c * p.x + s * p.z, y: p.y, z: -s * p.x + c * p.z, v: p.v }));
}
// What a camera reports: truth plus noise, bigger along its own depth (z) axis.
function observe(lm, r, sxy, sz) { return lm.map((p) => ({ x: p.x + gauss(r) * sxy, y: p.y + gauss(r) * sxy, z: p.z + gauss(r) * sz, v: p.v })); }
const rmse = (est, truth) => Math.sqrt(est.reduce((s, p, i) => s + (p.x - truth[i].x) ** 2 + (p.y - truth[i].y) ** 2 + (p.z - truth[i].z) ** 2, 0) / est.length);

test("horn recovers a known rotation between two camera frames", () => {
  const a = person(0.4), b = yaw(a, 90);
  const h = F.horn(a, b);
  assert.ok(h.rmsd < 1e-6, "rmsd " + h.rmsd);
  // Rotating B's points by q must land on A's.
  const M = F.qToMat(h.q);
  for (const i of [11, 15, 27]) {
    const p = F.mv(M, [b[i].x, b[i].y, b[i].z]);
    assert.ok(Math.hypot(p[0] - a[i].x, p[1] - a[i].y, p[2] - a[i].z) < 1e-6);
  }
});

test("horn needs enough shared, visible landmarks", () => {
  const a = person(), b = yaw(a, 90);
  for (let i = 0; i < 33; i++) if (i % 4) b[i].v = 0.1; // keep only ~8 -> then drop two more
  b[0].v = 0.1; b[4].v = 0.1; b[8].v = 0.1;
  assert.equal(F.horn(a, b), null);
});

test("Calibration averages noisy frames and locks", () => {
  const r = rng(7), cal = new F.Calibration({ need: 60 });
  for (let k = 0; k < 80; k++) {
    const truth = person(0.5 * Math.sin(k / 6));
    cal.add(observe(truth, r, 0.015, 0.045), observe(yaw(truth, 90), r, 0.015, 0.045));
  }
  assert.ok(cal.locked);
  assert.ok(cal.spread < 6, "spread deg " + cal.spread);
  // Compare with the exact rotation.
  const exact = F.horn(person(0), yaw(person(0), 90)).q;
  const d = Math.abs(cal.q.reduce((s, x, i) => s + x * exact[i], 0));
  assert.ok(2 * Math.acos(Math.min(1, d)) * 180 / Math.PI < 3, "calibration error under 3 degrees");
});

test("two cameras 90 degrees apart beat one on position and on a depth-heavy joint angle", () => {
  const r = rng(11), sxy = 0.015, sz = 0.045;
  const cal = new F.Calibration({ need: 60 });
  for (let k = 0; k < 70; k++) { const t = person(0.6 * Math.sin(k / 5)); cal.add(observe(t, r, sxy, sz), observe(yaw(t, 90), r, sxy, sz)); }
  assert.ok(cal.locked);

  let eA = 0, eF = 0, aA = 0, aF = 0, n = 0;
  for (let k = 0; k < 200; k++) {
    const truth = person(0.2 + 1.2 * (0.5 + 0.5 * Math.sin(k / 9))); // arm swings forward in depth for camera A
    const A = observe(truth, r, sxy, sz), Bv = observe(yaw(truth, 90), r, sxy, sz);
    const fused = F.fuse(A, Bv, cal.q, { sxy, sz });
    eA += rmse(A, truth) ** 2; eF += rmse(fused, truth) ** 2;
    const tr = B.jointAngles(truth).shoulder_l;
    aA += (B.jointAngles(A).shoulder_l - tr) ** 2; aF += (B.jointAngles(fused).shoulder_l - tr) ** 2; n++;
  }
  const rA = Math.sqrt(eA / n), rF = Math.sqrt(eF / n), dA = Math.sqrt(aA / n), dF = Math.sqrt(aF / n);
  assert.ok(rF < rA * 0.8, `position RMSE fused ${rF.toFixed(4)} vs single ${rA.toFixed(4)}`);
  assert.ok(dF < dA, `shoulder angle RMSE fused ${dF.toFixed(2)} vs single ${dA.toFixed(2)} deg`);
});

test("fuse falls back to whichever camera sees a landmark", () => {
  const t = person(0.3), A = t.map((p) => ({ ...p })), Bv = yaw(t, 90);
  const q = F.horn(t, Bv).q;
  A[15].v = 0.05; Bv[27].v = 0.05;
  const out = F.fuse(A, Bv, q);
  assert.equal(out[15].src, 1); assert.equal(out[27].src, 0); assert.equal(out[11].src, 2);
  assert.ok(Math.hypot(out[15].x - t[15].x, out[15].y - t[15].y, out[15].z - t[15].z) < 1e-6);
});

test("ClockSync converts phone stamps to computer time using the least-delayed sample", () => {
  const c = new F.ClockSync();
  c.update(100.3, 5000); c.update(100.1, 5000 - 100); // second one arrived with less delay
  assert.ok(Math.abs(c.offset - (100.1 - 4.9)) < 1e-9);
  assert.ok(Math.abs(c.update(110.0, 15000) - (15 + c.offset)) < 1e-9);
});

test("FrameBuffer interpolates and refuses stale data", () => {
  const mk = (x) => [{ x, y: 0, z: 0, v: 1 }];
  const fb = new F.FrameBuffer();
  fb.push(1.0, mk(0)); fb.push(1.1, mk(10));
  assert.ok(Math.abs(fb.at(1.05)[0].x - 5) < 1e-9);
  assert.ok(fb.at(1.15)); // within gap of the newest
  assert.equal(fb.at(1.5), null); // phone camera stalled
  assert.equal(fb.at(0.5), null);
});
