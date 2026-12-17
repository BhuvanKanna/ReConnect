// Unit tests for js/bodypose.js (run: node --test "tests/*.test.js")
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../js/bodypose.js");

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("angle3 right angle, straight line, and 3D", () => {
  near(B.angle3({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }), 90);
  near(B.angle3({ x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), 180);
  near(B.angle3({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), 90);
  assert.equal(B.angle3({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }), null);
});

// A standing person facing the camera, in metric world coordinates (y down), all landmarks visible.
function standing() {
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 1 }));
  const set = (i, x, y, z = 0) => (lm[i] = { x, y, z, v: 1 });
  set(11, 0.2, -0.5); set(12, -0.2, -0.5); set(23, 0.2, 0); set(24, -0.2, 0);
  set(13, 0.2, -0.2); set(15, 0.2, 0.1); set(14, -0.2, -0.2); set(16, -0.2, 0.1);
  set(25, 0.2, 0.45); set(27, 0.2, 0.9); set(26, -0.2, 0.45); set(28, -0.2, 0.9);
  set(19, 0.2, 0.2); set(20, -0.2, 0.2); set(31, 0.2, 0.95, -0.1); set(32, -0.2, 0.95, -0.1);
  return lm;
}

test("jointAngles: straight arms and legs, upright trunk, arm hanging", () => {
  const a = B.jointAngles(standing());
  near(a.elbow_l, 180); near(a.elbow_l_flex, 0);
  near(a.knee_r, 180); near(a.knee_r_flex, 0);
  near(a.shoulder_l, 0, 1); // arm hanging along the trunk
  near(a.trunk_lean, 0, 1); near(a.trunk_lateral, 0, 1);
  near(a.forearm_l_incl, 0, 1);
});

test("jointAngles: bent elbow reads as flexion, arm raised to the side reads ~90 at the shoulder", () => {
  const lm = standing();
  lm[15] = { x: 0.2, y: -0.2, z: 0.3, v: 1 }; // wrist forward: elbow bent 90
  lm[13] = { x: 0.5, y: -0.5, z: 0, v: 1 }; // elbow out to the side at shoulder height
  const a = B.jointAngles(lm);
  near(a.shoulder_l, 90, 1);
  assert.ok(a.elbow_l_flex > 30);
});

test("hidden or unsure landmarks give null, not a guess", () => {
  const lm = standing(); lm[13].v = 0.1;
  const a = B.jointAngles(lm);
  assert.equal(a.elbow_l, null); assert.equal(a.elbow_l_flex, null); assert.equal(a.shoulder_l, null);
  assert.notEqual(a.elbow_r, null);
});

test("trunk lean: leaning right 20 degrees", () => {
  const lm = standing(), s = Math.sin(20 * Math.PI / 180), c = Math.cos(20 * Math.PI / 180);
  lm[11].x = 0.2 - 0.5 * s; lm[12].x = -0.2 - 0.5 * s; lm[11].y = lm[12].y = -0.5 * c; // shoulders swing sideways
  near(B.jointAngles(lm).trunk_lean, 20, 0.5);
});

test("OneEuro passes steady values and tracks a step", () => {
  const f = new B.OneEuro(1, 0.05);
  let v = 0; for (let i = 0; i < 30; i++) v = f.filter(5, i / 30);
  near(v, 5, 1e-6);
  for (let i = 30; i < 90; i++) v = f.filter(15, i / 30);
  near(v, 15, 0.2);
});

test("interp: linear, null outside the data or across a gap", () => {
  const t = [0, 1, 2, 5], v = [0, 10, 20, 50];
  near(B.interp(t, v, 0.5), 5); near(B.interp(t, v, 1.5), 15);
  assert.equal(B.interp(t, v, -0.1), null); assert.equal(B.interp(t, v, 6), null);
  assert.equal(B.interp(t, v, 3, 1), null); // 2 -> 5 is a 3 s gap
});

// Camera at 30 fps seeing a 0.4 Hz back-and-forth; phone reports the same motion with its own clock
// (offset 1000 s) and 200 ms of extra delay.
function simulate(delay, offset = 1000) {
  const log = new B.SyncLog();
  const sig = (t) => 60 + 50 * Math.sin(2 * Math.PI * 0.4 * t) + 10 * Math.sin(2 * Math.PI * 1.1 * t);
  for (let t = 0; t < 30; t += 1 / 30) log.addPose(t, { elbow_l_flex: sig(t) });
  for (let t = 0; t < 30; t += 0.04) {
    const arrive = t + delay + 0.02; // the delay is applied to arrival (what we see), as network lag would
    log.addPhone(arrive, { t: (t + offset) * 1000, b: 0, g: 0, a: 0, mag: 0 }, { pitch: -sig(t - 0) + 100, roll: 0, yaw: 0 });
  }
  return log;
}

test("SyncLog estimates the phone clock offset from sent/arrival stamps", () => {
  const log = simulate(0.05);
  near(log.offset, -1000 + 0.02 + 0.05, 0.001);
});

test("estimateLag recovers a known delay, with a negative correlation allowed", () => {
  const log = simulate(0);
  // Phone samples were stamped (t + offset); estimated offset already removes the clock difference, so the
  // residual lag here is the 20 ms in-flight delay baked into `arrive`, which the min filter absorbs.
  const r = log.estimateLag("elbow_l_flex", "pitch");
  assert.ok(r, "found a match");
  assert.ok(r.r < -0.9, "phone pitch runs opposite to flexion: " + r.r);
  near(r.lag, 0, 0.05);
  // Now shift the phone's whole timeline by 200 ms and make sure the estimate finds it.
  for (const p of log.phone) p.tp += 0.2;
  const r2 = log.estimateLag("elbow_l_flex", "pitch");
  near(r2.lag, -0.2, 0.05);
  log.lag = r2.lag;
  const row = log.rows(["pitch"])[300];
  assert.ok(row.phone_pitch != null);
  near(row.phone_pitch + row.elbow_l_flex, 100, 5); // aligned: they mirror each other
});

test("estimateLag gives up when there is no movement", () => {
  const log = new B.SyncLog();
  for (let t = 0; t < 20; t += 1 / 30) log.addPose(t, { elbow_l_flex: 40 });
  for (let t = 0; t < 20; t += 0.04) log.addPhone(t, { t: t * 1000, b: 0, g: 0, a: 0, mag: 0 }, { pitch: 3, roll: 0, yaw: 0 });
  assert.equal(log.estimateLag("elbow_l_flex", "pitch"), null);
});

test("CSV has one row per camera frame with phone columns", () => {
  const log = simulate(0);
  const csv = log.toCSV(["pitch"]).split("\n");
  assert.equal(csv.length, log.pose.length + 1);
  assert.ok(csv[0].startsWith("t,elbow_l_flex,phone_pitch"));
});

test("rom summary", () => {
  assert.deepEqual(B.rom([10, null, 50, 30]), { min: 10, max: 50, span: 40, n: 3 });
  assert.equal(B.rom([null]), null);
});

test("ArmPicker follows the moving arm and ignores a bent arm at rest", () => {
  const { ArmPicker } = require("../js/bodypose.js");
  const bend = (t) => 90 + 20 * (1 - Math.cos(t * 2)); // 90 to 130 and back
  const run = (p, l, r, from, to) => { let o; for (let t = from; t < to; t += 0.1) o = p.pick(l(t), r(t), t); return o; };
  // affected right arm drinks while the left rests, more bent: stay on the right
  assert.equal(run(new ArmPicker("right"), () => 120, bend, 0, 8).side, "r");
  // a long still hold at the mouth does not hand over to the other arm
  const p = new ArmPicker("right"); run(p, () => 95, bend, 0, 3);
  assert.equal(run(p, () => 95, () => 130, 3, 12).side, "r");
  // the other arm does the exercise: follow it
  assert.equal(run(new ArmPicker("right"), bend, () => 92, 0, 4).side, "l");
  // a short dropout keeps the arm (no reading); a long one changes over
  const q = new ArmPicker("right"); q.pick(90, 90, 0);
  assert.deepEqual(q.pick(90, null, 0.5), { side: "r", v: null });
  assert.equal(q.pick(90, null, 1.2).side, "l");
});
