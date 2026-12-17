// Unit tests for js/imu.js: camera + phone sensor fusion (run: node --test "tests/*.test.js")
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../js/imu.js");

function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }
const R = Math.PI / 180;

// Skeleton (MediaPipe world, y down) with the right forearm at `incl` degrees from straight down, swinging
// forward (in the y-z plane); left arm hangs still.
function skeleton(incl, r, noiseDeg) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 0.99 }));
  const set = (i, x, y, z) => (lm[i] = { x, y, z, v: 0.99 });
  set(11, 0.2, -0.5, 0); set(12, -0.2, -0.5, 0);
  set(13, 0.2, -0.2, 0); set(15, 0.2, 0.08, 0); // left arm straight down
  set(14, -0.2, -0.2, 0); // right elbow below the shoulder
  const a = (incl + (noiseDeg ? gauss(r) * noiseDeg : 0)) * R;
  set(16, -0.2, -0.2 + 0.28 * Math.cos(a), -0.28 * Math.sin(a));
  for (const i of [17, 19, 21]) lm[i] = { ...lm[15] };
  for (const i of [18, 20, 22]) lm[i] = { ...lm[16] };
  return lm;
}
// Phone held so its -y axis lies along the forearm, tilted `grip` degrees in the hand. Returns earth "up" in
// phone axes (what the fusion uses) and the gyro rate vector.
function phoneUp(incl, grip, roll = 0) {
  const th = (incl - grip) * R, ph = roll * R;
  return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
}

// Forearm sweeps between 20 and 110 degrees, irregularly, for 20 s. Camera 30 fps with noise; phone 50 Hz,
// its stream `lag` seconds late on our clock.
function run({ lag = 0.12, grip = 7, camNoise = 4, seconds = 20, seed = 3 } = {}) {
  const r = rng(seed), f = new I.LimbFusion();
  const incl = (t) => 65 + 45 * Math.sin(2 * Math.PI * 0.35 * t) * Math.sin(2 * Math.PI * 0.07 * t + 0.6);
  const dIncl = (t) => (incl(t + 0.001) - incl(t - 0.001)) / 0.002;
  const evs = [];
  for (let t = 0; t < seconds; t += 1 / 30) evs.push({ t, cam: true });
  for (let t = 0; t < seconds; t += 0.02) evs.push({ t: t + lag, ph: t });
  evs.sort((a, b) => a.t - b.t);
  const errs = [], camErrs = [];
  for (const e of evs) {
    if (e.cam) f.addCamera(e.t, skeleton(incl(e.t), r, camNoise));
    else {
      const t = e.ph, out = f.addPhoneUp(e.t, phoneUp(incl(t), grip), [Math.abs(dIncl(t)) + gauss(r) * 2, 0, 0]);
      if (t > seconds * 0.6 && out.ready) { errs.push(out.forearmIncl - incl(t)); }
    }
  }
  for (let k = 0; k < 300; k++) camErrs.push(gauss(r) * camNoise);
  const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
  return { f, rms: rms(errs), n: errs.length, camRms: rms(camErrs) };
}

test("axisFromDown and rollAbout basics", () => {
  near(I.axisFromDown([0, 1, 0], [0, -1, 0]), 0); // -y points down when up = +y
  near(I.axisFromDown([0, 1, 0], [0, 1, 0]), 180);
  near(I.axisFromDown([1, 0, 0], [0, -1, 0]), 90);
});
function near(a, b, tol = 1e-6) { assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`); }

test("finds the hand holding the phone, the phone axis, the grip offset and the stream delay", () => {
  const { f } = run({ lag: 0.12, grip: 7 });
  assert.equal(f.side, "r");
  assert.equal(f.axis, "-y");
  near(f.offset, 7, 1.5);
  near(f.lag, -0.12, 0.05); // phone times are shifted back by the delay
});

test("fused forearm angle beats the camera alone", () => {
  const { rms, n, camRms } = run({ camNoise: 4 });
  assert.ok(n > 200);
  assert.ok(rms < camRms * 0.6, `fused ${rms.toFixed(2)} deg vs camera noise ${camRms.toFixed(2)} deg`);
  assert.ok(rms < 2.5, "fused error under 2.5 degrees: " + rms.toFixed(2));
});

test("no decision while the phone isn't moving", () => {
  const f = new I.LimbFusion();
  for (let t = 0; t < 8; t += 1 / 30) f.addCamera(t, skeleton(40, null, 0));
  for (let t = 0; t < 8; t += 0.02) f.addPhoneUp(t, phoneUp(40, 0), [0.5, 0, 0]);
  assert.equal(f.side, null);
  assert.equal(f.out.ready, false);
});

test("elbow flexion uses the phone-corrected forearm", () => {
  const { f } = run({ camNoise: 0.5 });
  // Upper arm hangs straight down, so elbow flexion equals the forearm's angle from down.
  near(f.out.elbowFlex, f.out.forearmIncl, 1.5);
});

test("phoneAt returns the holding hand's position", () => {
  const { f } = run();
  const lm = Array.from({ length: 33 }, () => ({ x: 0.1, y: 0.1, v: 1 }));
  for (const i of [16, 18, 20, 22]) lm[i] = { x: 0.7, y: 0.4, v: 1 };
  assert.deepEqual(f.phoneAt(lm), { x: 0.7, y: 0.4 });
});
