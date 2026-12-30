// Unit tests for js/cammeasure.js (run: node --test "tests/*.test.js").
// Each test builds a synthetic skeleton with a known joint angle and checks the measurement reads that angle,
// with the right sign. World axes as MediaPipe gives them: x to the picture's right (the person's LEFT when facing
// the camera), y down, z away from the camera. Origin at the hips.
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../js/bodypose.js");
const M = require("../js/cammeasure.js");

const near = (a, b, tol = 2) => assert.ok(a != null && Math.abs(a - b) <= tol, `${a} vs ${b}`);
const R = Math.PI / 180;

// A person standing facing the camera, arms hanging, head level.
function person() {
  const P = {
    0: [0, -0.68, -0.1], 2: [0.03, -0.71, -0.08], 5: [-0.03, -0.71, -0.08], 7: [0.07, -0.69, 0], 8: [-0.07, -0.69, 0],
    9: [0.02, -0.63, -0.09], 10: [-0.02, -0.63, -0.09],
    11: [0.2, -0.5, 0], 12: [-0.2, -0.5, 0], 13: [0.2, -0.22, 0], 14: [-0.2, -0.22, 0], 15: [0.2, 0.04, 0], 16: [-0.2, 0.04, 0],
    17: [0.21, 0.12, 0.01], 18: [-0.21, 0.12, 0.01], 19: [0.19, 0.12, -0.01], 20: [-0.19, 0.12, -0.01], 21: [0.18, 0.1, -0.02], 22: [-0.18, 0.1, -0.02],
    23: [0.1, 0, 0], 24: [-0.1, 0, 0], 25: [0.1, 0.42, 0], 26: [-0.1, 0.42, 0], 27: [0.1, 0.84, 0], 28: [-0.1, 0.84, 0],
    29: [0.1, 0.9, 0.05], 30: [-0.1, 0.9, 0.05], 31: [0.1, 0.9, -0.15], 32: [-0.1, 0.9, -0.15],
  };
  return Array.from({ length: 33 }, (_, i) => (P[i] ? { x: P[i][0], y: P[i][1], z: P[i][2], v: 1 } : { x: 0, y: 0, z: 0, v: 0 }));
}
// A camera frame from world points: the picture is a straight-on projection (x, y scaled into 0..1).
function frame(W) {
  const lm = W.map((p) => ({ x: 0.5 + p.x * 0.45, y: 0.5 + p.y * 0.45, z: p.z, v: p.v }));
  const flat = lm.map((p) => ({ x: p.x, y: p.y, z: 0, v: p.v }));
  return { lm, world: W, angles: B.jointAngles(W), angles2d: B.jointAngles(flat), width: 1, height: 1 };
}
const set = (W, i, x, y, z) => { W[i] = { x, y, z, v: 1 }; };
// Put the right arm (shoulder 12) at an elevation `deg` out to the side (toward the picture's left).
function rightArmOut(W, deg) {
  const s = W[12], L1 = 0.28, L2 = 0.26, dx = -Math.sin(deg * R), dy = Math.cos(deg * R);
  set(W, 14, s.x + dx * L1, s.y + dy * L1, 0); set(W, 16, s.x + dx * (L1 + L2), s.y + dy * (L1 + L2), 0);
  set(W, 20, s.x + dx * (L1 + L2 + 0.08), s.y + dy * (L1 + L2 + 0.08), 0);
}

test("shoulder elevation reads the real angle: 15, 90 and 175 degrees", () => {
  for (const deg of [15, 90, 175]) {
    const W = person(); rightArmOut(W, deg); const f = frame(W);
    near(M.elevation(f, "r", "2d"), deg); near(M.elevation(f, "r", "3d"), deg);
  }
});

test("hand position: right hand moving to the patient's right moves right on the mirrored screen, and up is +", () => {
  const W = person(), f0 = frame(W), h0 = M.hand(f0, "r");
  const W2 = person(); set(W2, 16, W[16].x - 0.2, W[16].y, 0); set(W2, 20, W[20].x - 0.2, W[20].y, 0);
  assert.ok(M.hand(frame(W2), "r").x > h0.x + 0.2);
  const W3 = person(); set(W3, 16, W[16].x, W[16].y - 0.3, 0); set(W3, 20, W[20].x, W[20].y - 0.3, 0);
  assert.ok(M.hand(frame(W3), "r").y > h0.y + 0.3);
});

test("hand to mouth, facing the camera: 0 at rest, 1 at the mouth, halfway in between, whatever the path", () => {
  const st = {}, at = (x, y) => { const W = person(); set(W, 16, x, y, -0.2); set(W, 20, x, y, -0.25); return W; };
  const read = (W, t) => { const f = frame(W); f.t = t; return M.handToMouth(f, "r", st); };
  const mouthY = (person()[9].y + person()[10].y) / 2;
  near(read(at(-0.25, -0.05), 0), 0, 0.02); // hand on the table
  const half = read(at(-0.18, mouthY + 0.3), 0.1); assert.ok(half > 0.3 && half < 0.75, `${half}`);
  assert.ok(read(at(-0.04, mouthY + 0.05), 0.2) > 0.95); // cup at the lips
  assert.ok(read(at(-0.25, -0.05), 0.3) < 0.05);
  assert.ok(read(at(-0.5, -0.4), 0.4) < 0.45, "lifting the hand out to the side is not drinking");
  // the cup hides the mouth, then the whole face: the eyes and nose, then the shoulders, still say where it is
  const lips = at(-0.04, mouthY + 0.05); lips[9].v = lips[10].v = 0; assert.ok(read(lips, 0.5) > 0.95);
  for (const i of [0, 2, 5, 7, 8]) lips[i].v = 0; assert.ok(read(lips, 0.6) > 0.95);
});

test("mouth from the eyes and nose is close to the real one, also with the head tilted", () => {
  for (const deg of [0, 20, -20]) {
    const W = person(), a = deg * R;
    for (const i of [0, 2, 5, 7, 8, 9, 10]) { const x = W[i].x, y = W[i].y + 0.6; W[i] = { ...W[i], x: x * Math.cos(a) - y * Math.sin(a), y: -0.6 + x * Math.sin(a) + y * Math.cos(a) }; }
    const f = frame(W), m = M.mouthAt(f, {}), r = { x: (f.lm[9].x + f.lm[10].x) / 2, y: (f.lm[9].y + f.lm[10].y) / 2 };
    assert.ok(Math.hypot(m.x - r.x, m.y - r.y) < m.sw * 0.12, `${deg}`);
  }
});

test("trunk: side bend to the right, forward lean, and turning right are all +", () => {
  const side = person(), k = Math.sin(15 * R) * 0.5;
  for (const i of [0, 2, 5, 7, 8, 9, 10, 11, 12]) side[i] = { ...side[i], x: side[i].x - k };
  near(M.trunkSide(frame(side)), 15, 1.5);
  const fwd = person();
  for (const i of [0, 2, 5, 7, 8, 9, 10, 11, 12]) fwd[i] = { ...fwd[i], z: fwd[i].z - 0.5 * Math.sin(20 * R) };
  near(M.trunkForward(frame(fwd)), 20, 3);
  const turn = person(), a = 30 * R;
  set(turn, 11, 0.2 * Math.cos(a), -0.5, -0.2 * Math.sin(a)); set(turn, 12, -0.2 * Math.cos(a), -0.5, 0.2 * Math.sin(a));
  near(M.trunkTurn(frame(turn)), 30);
});

test("head: turn right, look up and right ear to the right shoulder are all +", () => {
  const W = person(), a = 40 * R;
  set(W, 7, 0.07 * Math.cos(a), -0.69, -0.07 * Math.sin(a)); set(W, 8, -0.07 * Math.cos(a), -0.69, 0.07 * Math.sin(a));
  near(M.headTurn(frame(W)), 40);
  const up = person(), p0 = M.headPitch(frame(up));
  set(up, 0, 0, -0.68 - 0.1 * Math.sin(25 * R), -0.1 * Math.cos(25 * R));
  assert.ok(M.headPitch(frame(up)) > p0 + 15);
  const tilt = person(), t = 20 * R; // rotate the eyes around the head's centre: the right eye (5, picture left) goes down
  set(tilt, 2, 0.03 * Math.cos(t), -0.71 - 0.03 * Math.sin(t), -0.08); set(tilt, 5, -0.03 * Math.cos(t), -0.71 + 0.03 * Math.sin(t), -0.08);
  near(M.headTilt(frame(tilt)), 20, 1);
  // leaning the whole body to the side tips the eyes and the shoulders together: not a head tilt
  const lean = person(), c = { x: 0, y: 0 }, k = 15 * R;
  for (const i of [0, 2, 5, 7, 8, 9, 10, 11, 12]) { const p = lean[i]; lean[i] = { ...p, x: p.x * Math.cos(k) - p.y * Math.sin(k), y: p.x * Math.sin(k) + p.y * Math.cos(k) }; }
  near(M.headTilt(frame(lean)), 0, 1);
});

// Right forearm pointing at the camera from a bent elbow; the hand's points set by palm direction and wrist bend.
function rightHand(palm, bend) {
  const W = person();
  set(W, 14, -0.2, -0.2, 0); set(W, 16, -0.2, -0.2, -0.25);
  const rad = { down: [1, 0, 0], thumbUp: [0, -1, 0], up: [-1, 0, 0] }[palm]; // thumb-side direction
  const back = { down: [0, -1, 0], thumbUp: [-1, 0, 0], up: [0, 1, 0] }[palm]; // out of the back of the hand
  const fa = [0, 0, -1], c = Math.cos(bend * R), s = Math.sin(bend * R), h = fa.map((x, i) => x * c + back[i] * s);
  const k = { x: -0.2 + h[0] * 0.08, y: -0.2 + h[1] * 0.08, z: -0.25 + h[2] * 0.08 };
  set(W, 20, k.x + rad[0] * 0.03, k.y + rad[1] * 0.03, k.z + rad[2] * 0.03); // index: thumb side
  set(W, 18, k.x - rad[0] * 0.03, k.y - rad[1] * 0.03, k.z - rad[2] * 0.03); // pinky
  return frame(W);
}

test("forearm rotation: thumb up = 0, palm down = +90 (pronation), palm up = -90", () => {
  near(M.forearmRot(rightHand("thumbUp", 0), "r"), 0);
  near(M.forearmRot(rightHand("down", 0), "r"), 90);
  near(M.forearmRot(rightHand("up", 0), "r"), -90);
});

test("wrist bend: back of the hand up = + (extension), palm curled = - (flexion)", () => {
  near(M.wristFlex(rightHand("down", 0), "r"), 0);
  near(M.wristFlex(rightHand("down", 30), "r"), 30);
  near(M.wristFlex(rightHand("down", -40), "r"), -40);
});

test("ankle: standing = 0, toes up = +, toes pointed = -", () => {
  near(M.ankle(frame(person()), "r"), 0, 4);
  const up = person(); set(up, 32, -0.1, 0.9 - 0.2 * Math.sin(20 * R), 0.05 - 0.2 * Math.cos(20 * R)); set(up, 30, -0.1, 0.9, 0.05);
  near(M.ankle(frame(up), "r"), 20, 4);
});

test("steering wheel: the right hand going down reads + (clockwise)", () => {
  const W = person(); const c = 0.25 * Math.cos(20 * R), d = 0.25 * Math.sin(20 * R); set(W, 15, c, -0.3 - d, -0.2); set(W, 16, -c, -0.3 + d, -0.2);
  near(M.wheel(frame(W)), 20, 1);
});

test("arm swing and forearm out: toward the patient's right side reads +", () => {
  const W = person(); rightArmOut(W, 20);
  near(M.armSwing(frame(W), "r"), 20, 1);
  const G = person(); set(G, 14, -0.2, -0.22, 0); set(G, 16, -0.2 - 0.25 * Math.sin(35 * R), -0.22, -0.25 * Math.cos(35 * R));
  near(M.forearmOut(frame(G), "r"), 35);
});

test("hidden points give null, never a guess", () => {
  const W = person(); W[16].v = 0.1;
  const f = frame(W);
  assert.equal(M.hand(f, "r"), null); assert.equal(M.forearmRot(f, "r"), null); assert.equal(M.wheel(f), null);
});

test("speed meter: a hand moving 1 m/s reads about 3", () => {
  const sp = M.speedMeter(3), W = person();
  let v = 0;
  for (let i = 0; i < 10; i++) { const w = person(); set(w, 16, -0.2 + i * 0.05, 0.04, 0); v = sp(frame(w), 16, i * 0.05); }
  near(v, 3, 0.2);
  void W;
});

test("heel lift: foot flat = 0, heel raised = +, seen side-on", () => {
  // side-on picture of the right foot: heel at x 0.5, toes 0.2 further along, both on the floor (y 0.9)
  const W = person();
  set(W, 30, 0.5, 0.9, 0); set(W, 32, 0.7, 0.9, 0);
  near(M.heelLift(frame(W), "r"), 0, 1);
  // heel 0.05 up: atan(0.05 / 0.2) = 14 degrees (the frame halves both, so the angle is the same)
  set(W, 30, 0.5, 0.85, 0);
  near(M.heelLift(frame(W), "r"), 14, 1);
  // toes the other way (facing left): same reading
  set(W, 30, 0.5, 0.85, 0); set(W, 32, 0.3, 0.9, 0);
  near(M.heelLift(frame(W), "r"), 14, 1);
  W[32].v = 0;
  assert.equal(M.heelLift(frame(W), "r"), null);
});

test("swing counter: counts each full up-and-down swing, ignores small wobbles and where zero is", () => {
  const c = M.swingCounter(10);
  const feed = (xs) => xs.flatMap((x) => [x, x, x]).map((x) => c(x)).pop(); // each reading held for a few frames, as a real movement is
  assert.equal(feed([5, 6, 4, 8, 5]), 0); // wobble smaller than 10
  assert.equal(feed([12, 17, 20]), 0); // up, not yet down
  assert.equal(feed([14, 9]), 1); // down 11 from the top of 20: one
  assert.equal(feed([null, 12]), 1); // a hidden reading changes nothing; up only 3 from the bottom (9)
  assert.equal(feed([25, 30, 18]), 2); // offset doesn't matter: 9 -> 30 -> 18
  assert.equal(feed([-40, -20, -35]), 3);
  // one wild reading on its own is not a swing
  const d = M.swingCounter(10); let n = 0;
  for (const x of [5, 5, 5, 40, 5, 5, 5, 5, -30, 5, 5, 5]) n = d(x);
  assert.equal(n, 0);
});

test("forearm out: swinging the right forearm in across the belly reads - (inward rotation)", () => {
  const G = person();
  set(G, 14, -0.2, -0.22, 0); // elbow at the side, bent 90 degrees
  const L = 0.26, deg = 40; // forearm turned 40 degrees in, toward the person's left (the picture's right)
  set(G, 16, -0.2 + Math.sin(deg * R) * L, -0.22, -Math.cos(deg * R) * L);
  near(M.forearmOut(frame(G), "r"), -40);
});

test("shoulder rise: a shrug reads bigger, by about 10 for a shoulder lifted 4 cm", () => {
  const W = person(), start = M.shoulderRise(frame(W), "r");
  assert.ok(start != null && start < 0, "the shoulders sit below the ears");
  const up = person(); up[12] = Object.assign({}, up[12], { y: up[12].y - 0.04 });
  near(M.shoulderRise(frame(up), "r") - start, 10, 1.5);
  near(M.shoulderRise(frame(up), "l") - start, 0, 0.5);
  const noShoulder = person(); noShoulder[11].v = 0;
  assert.equal(M.shoulderRise(frame(noShoulder), "r"), null);
});

test("shrug: only the side being trained counts", () => {
  const run = (own, other) => {
    const st = {}; let v = 0;
    for (let i = 0; i < 40; i++) { const W = person(), k = i < 20 ? 0 : 1; W[12] = { ...W[12], y: W[12].y - own * k }; W[11] = { ...W[11], y: W[11].y - other * k }; const f = frame(W); f.t = i / 15; v = M.shrugOf(f, "r", st); }
    return v;
  };
  near(run(0.04, 0), 10, 1.5);       // the right shoulder alone
  near(run(0.04, 0.04), 10, 1.5);    // both together
  assert.ok(run(0, 0.04) <= 0);      // the left alone
  assert.ok(run(0.012, 0.04) < 1);   // the left, dragging the right up a little
});

test("wrist angles from the hand tracker's directions match the body model's when they agree", () => {
  // elbow bent, forearm pointing at the camera, hand a little bent and turned
  const bend = (W) => { set(W, 16, -0.2, -0.22, -0.26); set(W, 18, -0.215, -0.2, -0.34); set(W, 20, -0.17, -0.21, -0.345); return W; };
  const W = bend(person()), f = frame(W);
  const n = (v) => { const L = Math.hypot(...v); return v.map((x) => x / L); };
  const m = { x: (W[18].x + W[20].x) / 2, y: (W[18].y + W[20].y) / 2, z: (W[18].z + W[20].z) / 2 };
  const ha = { h: n([m.x - W[16].x, m.y - W[16].y, m.z - W[16].z]), r: n([W[20].x - W[18].x, W[20].y - W[18].y, W[20].z - W[18].z]) };
  for (const fn of ["wristFlex", "wristDev", "forearmRot"]) near(M[fn](f, "r", ha), M[fn](f, "r"), 0.5);
  // with the hand tracker the body model's hand points aren't needed
  const W2 = bend(person()); W2[18].v = 0; W2[20].v = 0;
  assert.ok(M.wristFlex(frame(W2), "r") == null);
  assert.ok(M.wristFlex(frame(W2), "r", ha) != null);
});

// The same person turned side-on, facing the picture's left: forward (-z) becomes -x.
const sideways = (W) => W.map((p) => ({ x: p.z, y: p.y, z: -p.x, v: p.v }));

test("forearm turn (facing the camera, from the picture): elbow tucked, forearm out reads +, in across the belly -", () => {
  for (const deg of [-35, 0, 30, 60]) {
    const W = person(), a = deg * R; // right elbow tucked at the side, forearm 0.85 of the upper arm
    set(W, 16, -0.2 - Math.sin(a) * 0.238, -0.22, -Math.cos(a) * 0.238);
    near(M.forearmTurn(frame(W), "r"), deg, 3);
  }
});

test("fists apart: together in front 0, beside the body about 100, one hand alone or hanging arms don't score", () => {
  const W = (r, l, y = -0.2) => { const P = person(); set(P, 14, -0.24, -0.24, 0.05); set(P, 13, 0.24, -0.24, 0.05); set(P, 16, -r, y, -0.2); set(P, 15, l, y, -0.2); return frame(P); };
  near(M.fistsApart(W(0.04, 0.04), "r"), 0, 2);
  assert.ok(M.fistsApart(W(0.24, 0.24), "r") > 95);
  const mid = M.fistsApart(W(0.14, 0.14), "r"); assert.ok(mid > 25 && mid < 65, `${mid}`);
  assert.ok(M.fistsApart(W(0.04, 0.26), "r") < 15, "the trained side has to move");
  assert.ok(M.fistsApart(W(0.26, 0.04), "r") < 15, "and so does the other");
  near(M.fistsApart(frame(person()), "r"), 0, 0.1);
});

test("push (side-on): the hand's place in front of the shoulder, as a share of the arm", () => {
  const st = {}, arm = (fwd, elbowDown) => { const W = person(); set(W, 14, -0.2, -0.5 + elbowDown, -fwd * 0.5); set(W, 16, -0.2, -0.5, -fwd); return frame(sideways(W)); };
  let v; for (let i = 0; i < 10; i++) v = M.pushReach(arm(0.54, 0.02), "r", true, st);
  assert.ok(v > 95 && v < 105, `straight arm ${v}`);
  v = M.pushReach(arm(0.14, 0.26), "r", true, st); assert.ok(v > 15 && v < 35, `hand at the chest ${v}`);
  // a badly seen face for one frame can't turn the push around
  const odd = arm(0.54, 0.02); for (const i of [0]) odd.lm[i] = { ...odd.lm[i], x: 1 - odd.lm[i].x };
  assert.ok(M.pushReach(odd, "r", true, st) > 90);
});

test("reach punch (side-on): pushing the straight arm 5 cm further forward adds about 5 / arm length x 100", () => {
  // the shoulder blade carries the whole straight arm forward
  const arm = (push) => { const W = person(); set(W, 12, -0.2, -0.5, -push); set(W, 14, -0.2, -0.5, -0.28 - push); set(W, 16, -0.2, -0.5, -0.54 - push); return frame(sideways(W)); };
  const d = M.punchReach(arm(0.05), "r") - M.punchReach(arm(0), "r");
  near(d, (0.05 / 0.54) * 100, 1.5);
  assert.ok(M.punchReach(arm(0), "r") > 80); // the hand is well in front of the hips
  // a badly seen face for one frame can't turn the reach around
  const st = {}; for (let i = 0; i < 10; i++) { const fr = arm(0); fr.t = i / 20; M.punchReach(fr, "r", st); }
  const odd = arm(0); odd.t = 1; odd.lm[0] = { ...odd.lm[0], x: 1 - odd.lm[0].x };
  assert.ok(M.punchReach(odd, "r", st) > 80);
  assert.ok(M.punchReach(odd, "r") < 0); // without the settled direction it would read backwards
});

test("arm plane: 0 straight in front, 90 out to the side, whichever way the camera looks", () => {
  const fwd = person(); set(fwd, 14, -0.2, -0.5, -0.28); set(fwd, 16, -0.2, -0.5, -0.54);
  near(M.armPlane(frame(fwd), "r"), 0, 3);
  const side = person(); rightArmOut(side, 90); near(M.armPlane(frame(side), "r"), 90, 3);
  // the same forward raise seen side-on: turn the whole body 90 degrees around the vertical
  const turn = (W) => W.map((p) => ({ x: -p.z, y: p.y, z: p.x, v: p.v }));
  near(M.armPlane(frame(turn(fwd)), "r"), 0, 3);
  assert.equal(M.armPlane(frame(person()), "r"), null); // hanging: no direction
});

test("form checks: a problem counts once it lasts half a second, and is counted once per time", () => {
  const out = person(); rightArmOut(out, 55);
  const st = {}; let got = null;
  for (let i = 0; i <= 12; i++) { const f = frame(out); f.t = i * 0.05; got = M.formIssue(f, "r", st, ["tucked"]); if (i < 9) assert.equal(got, null, `t ${f.t}`); }
  assert.equal(got.key, "tucked"); assert.equal(st.times.tucked, 1);
  const tucked = person(); const f = frame(tucked); f.t = 1; assert.equal(M.formIssue(f, "r", st, ["tucked"]), null);
  // a bent elbow during a raise
  const bent = person(); set(bent, 14, -0.2, -0.5, -0.28); set(bent, 16, -0.2, -0.76, -0.28);
  const st2 = { plane: "3d" }; let b = null;
  for (let i = 0; i <= 12; i++) { const g = frame(bent); g.t = i * 0.05; b = M.formIssue(g, "r", st2, ["elbow", "forward"]); }
  assert.equal(b.key, "elbow");
  // straight forward raise, elbow straight: nothing to say
  const good = person(); set(good, 14, -0.2, -0.5, -0.28); set(good, 16, -0.2, -0.5, -0.54);
  const st3 = { plane: "3d" }; let n = null;
  for (let i = 0; i <= 12; i++) { const g = frame(good); g.t = i * 0.05; n = M.formIssue(g, "r", st3, ["elbow", "forward", "lean"]); }
  assert.equal(n, null);
});

// ---- legs (Dec 2026): Spero Rehab's leg list
// Swing the right thigh (hip 24) to `flex` degrees forward (- = back) and `abd` degrees out to the right side.
function rightLeg(W, flex, abd = 0) {
  const h = W[24], Lt = 0.42, Ls = 0.42;
  const d = [-Math.sin(abd * R), Math.cos(flex * R) * Math.cos(abd * R), -Math.sin(flex * R) * Math.cos(abd * R)];
  set(W, 26, h.x + d[0] * Lt, h.y + d[1] * Lt, h.z + d[2] * Lt);
  set(W, 28, h.x + d[0] * (Lt + Ls), h.y + d[1] * (Lt + Ls), h.z + d[2] * (Lt + Ls));
}
test("thigh direction: forward kick +, back kick -, out to the side + for either leg, from any camera angle", () => {
  near(M.hipSwing(frame(person()), "r"), 0); near(M.hipOut(frame(person()), "r"), 0);
  for (const [fl, ab] of [[30, 0], [-15, 0], [0, 20], [20, 15]]) {
    const W = person(); rightLeg(W, fl, ab); const f = frame(W);
    near(M.hipSwing(f, "r"), fl, 3); near(M.hipOut(f, "r"), ab, 3);
  }
  // the left leg out to its own side (the picture's right) is + too
  const W = person(); set(W, 25, 0.1 + 0.42 * Math.sin(20 * R), 0.42 * Math.cos(20 * R), 0); near(M.hipOut(frame(W), "l"), 20, 3);
  // turned 90 degrees to the camera: the same kick reads the same
  const T = person(); rightLeg(T, 30);
  const turn = T.map((p) => ({ x: -p.z, y: p.y, z: p.x, v: p.v })); near(M.hipSwing(frame(turn), "r"), 30, 3);
});
test("knee bend and hip bend: straight leg 0, a bent knee reads its bend", () => {
  const W = person(); const s = W[26]; set(W, 28, s.x, s.y + 0.42 * Math.cos(60 * R), s.z + 0.42 * Math.sin(60 * R));
  near(M.knee(frame(W), "r", "3d"), 60, 3); near(M.knee(frame(person()), "r", "3d"), 0, 3);
  near(M.hipBend(frame(person()), "r"), 0, 3);
  const K = person(); rightLeg(K, 0); set(K, 26, -0.1 - 0.42 * Math.sin(40 * R), 0.42 * Math.cos(40 * R), 0); near(M.hipBend(frame(K), "r"), 40, 3);
});
test("pelvis roll: 0 while the hips stay stacked, the turn in degrees once they roll back", () => {
  // lying on the left side, facing the camera: the right hip is on top
  const lying = (deg) => { const W = person(), c = 0.1 * Math.cos(deg * R), n = 0.1 * Math.sin(deg * R); set(W, 23, 0, c, -n); set(W, 24, 0, -c, n); return W; };
  const st = {}; for (let i = 0; i < 12; i++) M.pelvisRoll(frame(lying(0)), st);
  near(M.pelvisRoll(frame(lying(0)), st), 0, 1); near(M.pelvisRoll(frame(lying(30)), st), 30, 3);
});
test("feet apart: as a share of the hip width", () => {
  near(M.feetApart(frame(person())), 1, 0.05);
  const W = person(); set(W, 27, -0.1, 0.84, 0); near(M.feetApart(frame(W)), 0, 0.05);
});

test("shrug form: tipping the head toward the shoulder is caught, a real shrug is not", () => {
  // tip the head: rotate the face points (nose, eyes, ears) about the neck by `deg`
  const tipped = (deg) => { const W = person(), c = { x: 0, y: -0.55 }, a = deg * R; for (const i of [0, 2, 5, 7, 8, 9, 10]) { const p = W[i], dx = p.x - c.x, dy = p.y - c.y; W[i] = { ...p, x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) }; } return W; };
  const run = (late) => { const st = {}; let got = null; for (let i = 0; i < 50; i++) { const f = frame(i < 20 ? person() : late()); f.t = i / 15; got = M.formIssue(f, "r", st, ["headtilt"]) || got; } return got; };
  assert.equal(run(() => tipped(18)).key, "headtilt");
  assert.equal(run(() => { const W = person(); W[12] = { ...W[12], y: W[12].y - 0.04 }; return W; }), null);
});
