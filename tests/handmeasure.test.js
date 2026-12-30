// Unit tests for js/handmeasure.js (run: node --test "tests/*.test.js").
// Synthetic hands in metres, palm facing the camera, fingers up (y down, so up is -y).
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../js/handmeasure.js");

const P = (x, y, z = 0) => ({ x, y, z });
// Knuckles across the top of the palm, wrist at the origin. Palm length (wrist to middle knuckle) is 0.09 m.
const KNUCKLE = { 5: P(-0.03, -0.085), 9: P(-0.005, -0.09), 13: P(0.018, -0.085), 17: P(0.038, -0.075) };
function hand({ curl = 0, thumbTo = null } = {}) {
  const W = Array.from({ length: 21 }, () => P(0, 0));
  W[0] = P(0, 0);
  // fingers: straight up when curl = 0, folded back down toward the wrist when curl = 1
  for (const k of [5, 9, 13, 17]) {
    const b = KNUCKLE[k], seg = 0.03;
    W[k] = b;
    let x = b.x, y = b.y, z = 0, a = 0;
    for (let j = 1; j <= 3; j++) { a += (curl * Math.PI * 0.75) / 3 * (j === 1 ? 1.4 : 1); y -= seg * Math.cos(a); z -= seg * Math.sin(a); W[k + j] = P(x, y, z); }
  }
  // thumb out to the side, or its tip moved onto a given point
  W[1] = P(-0.035, -0.02); W[2] = P(-0.06, -0.035); W[3] = P(-0.08, -0.05); W[4] = P(-0.095, -0.065);
  if (thumbTo) { const t = thumbTo(W); W[4] = P(t.x, t.y, t.z); W[3] = P((W[2].x + t.x) / 2, (W[2].y + t.y) / 2, t.z / 2); }
  return W;
}
const wrap = (W) => ({ world: W, lm: W.map((p) => ({ x: 0.5 + p.x, y: 0.5 + p.y })) });

test("openness: a straight hand reads far more open than a fist, whatever the hand's distance", () => {
  const open = H.openness(hand()), fist = H.openness(hand({ curl: 1 }));
  assert.ok(open > 170 && open < 210, `open ${open}`);
  assert.ok(fist < 120, `fist ${fist}`);
  // the same hand twice as big (or twice as near) reads the same
  const big = hand().map((p) => P(p.x * 2, p.y * 2, p.z * 2));
  assert.ok(Math.abs(H.openness(big) - open) < 0.01);
});

test("pinch gaps: each pinch closes its own gap", () => {
  const apart = hand();
  const tip = hand({ thumbTo: (W) => W[8] }), key = hand({ curl: 0.5, thumbTo: (W) => P(W[6].x - 0.008, W[6].y, W[6].z) });
  const tri = hand({ thumbTo: (W) => P((W[8].x + W[12].x) / 2, W[8].y, 0) });
  assert.ok(H.tipGap(apart) > 50 && H.tipGap(tip) < 3);
  assert.ok(H.keyGap(apart) > 25 && H.keyGap(key) < 12, `${H.keyGap(apart)} ${H.keyGap(key)}`);
  // tripod needs both index and middle near the thumb: the tip pinch alone leaves the middle finger away
  assert.ok(H.tripodGap(tip) > 15, `${H.tripodGap(tip)}`);
  const tri2 = hand({ thumbTo: (W) => W[8] }); tri2[12] = P(tri2[8].x + 0.008, tri2[8].y, 0);
  assert.ok(H.tripodGap(tri2) < 12, `${H.tripodGap(tri2)}`);
  assert.ok(H.tripodGap(tri) < H.tripodGap(apart));
});

test("pick: nearest the body's wrist when given, else the biggest hand in the picture", () => {
  const a = wrap(hand()), b = wrap(hand().map((p) => P(p.x * 1.5, p.y * 1.5, 0)));
  b.lm = b.lm.map((p) => ({ x: p.x + 0.3, y: p.y }));
  assert.equal(H.pick([a, b], null), b);
  assert.equal(H.pick([a, b], { x: 0.5, y: 0.5 }), a);
  assert.equal(H.pick([a, b], { x: 0.05, y: 0.05 }), null); // nowhere near either: not a guess
});

test("axes: the hand points up and its thumb side is toward -x for this right hand", () => {
  const q = H.axes(hand());
  assert.ok(q.h[1] < -0.95);
  assert.ok(q.r[0] < -0.9);
});

// Feed a sequence: [value, seconds] pairs at 20 readings a second.
function run(ctr, seq) { for (const [v, s] of seq) for (let k = 0; k < Math.round(s * 20); k++) ctr.feed(v, 0.05); return ctr; }

test("grip counter: learns the range, counts a held squeeze, not a short one, and ignores jitter", () => {
  const c = H.gripCounter({ minSpan: 20, hold: 1 });
  run(c, [[190, 1], [188, 0.5], [191, 0.5]]); // only jitter: no range yet
  assert.equal(c.ready, false); assert.equal(c.count, 0);
  run(c, [[100, 1.5], [190, 1]]); // first full squeeze, held 1.5 s
  assert.equal(c.ready, true); assert.equal(c.count, 1);
  run(c, [[100, 0.4], [190, 1]]); // too short
  assert.equal(c.count, 1); assert.equal(c.short, 1);
  run(c, [[120, 1.2], [128, 0.2], [118, 0.2], [190, 1]]); // trembling while closed: still one rep
  assert.equal(c.count, 2);
});

test("grip counter: a weak hand counts against its own smaller range", () => {
  const c = H.gripCounter({ minSpan: 20, hold: 0.5 });
  for (let r = 0; r < 3; r++) run(c, [[160, 1], [132, 1]]); // only 28 points of movement
  run(c, [[160, 1]]);
  assert.equal(c.count, 3);
});

// A right hand in a thumbs-up fist, pointing at the camera (-z), turned by `deg` around its own axis
// (+ = palm down, which turns the right thumb toward the picture's right, +x). curl: how closed the fingers are.
function thumbsUp(deg, curl = 1, thumbBend = 0) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // in the hand's own frame: x across (thumb side = up when deg = 0), along = toward the camera
  const pts = { 0: [0, 0, 0], 9: [0, 0, 0.09], 5: [0.02, 0, 0.085], 13: [-0.018, 0, 0.085], 17: [-0.035, 0, 0.075], 1: [0.03, 0.01, 0.02], 2: [0.045, 0.012, 0.04], 3: [0.065 - thumbBend * 0.01, 0.012, 0.045], 4: [0.085 - thumbBend * 0.02, 0.012, 0.05 + thumbBend * 0.01] };
  for (const [k, tip] of [[5, 8], [9, 12], [13, 16], [17, 20]]) { const b = pts[k]; pts[tip - 2] = [b[0], -0.02 * curl, b[2] + 0.03 * (1 - curl)]; pts[tip - 1] = [b[0], -0.03 * curl, b[2] + 0.055 * (1 - curl)]; pts[tip] = [b[0], -0.025 * curl, b[2] + 0.08 * (1 - curl * 1.1)]; }
  // hand frame -> camera: "up" in the hand (first value) is -y rotated toward +x by deg; along is -z
  const W = [];
  for (let i = 0; i < 21; i++) { const [u, w, al] = pts[i]; W[i] = P(u * s + w * c, -(u * c) + w * s, -al); }
  return W;
}

test("thumb rotation: thumb up reads 0, palm down +, palm up -, on the right hand", () => {
  for (const deg of [-60, -30, 0, 25, 50, 80]) {
    const v = H.thumbRot(thumbsUp(deg), "r");
    assert.ok(Math.abs(v - deg) < 6, `${deg}: ${v}`);
  }
});

test("thumb rotation: the fingers' curl and a bent thumb tip don't change it", () => {
  for (const curl of [0, 0.5, 1]) assert.ok(Math.abs(H.thumbRot(thumbsUp(30, curl), "r") - H.thumbRot(thumbsUp(30, 1), "r")) < 0.5, `curl ${curl}`);
  assert.ok(Math.abs(H.thumbRot(thumbsUp(30, 1, 1), "r") - 30) < 10);
});

test("thumb rotation: the left hand reads the same turn the other way", () => {
  const v = H.thumbRot(thumbsUp(40), "r"), w = H.thumbRot(thumbsUp(40), "l");
  assert.ok(Math.abs(v + w) < 0.01);
});

test("thumb lean: toward the patient's right reads + on either hand", () => {
  assert.ok(H.thumbLean(thumbsUp(-40), "r") > 30, "right hand, palm turning up");
  const right = thumbsUp(-40), left = right.map((p) => ({ ...p, x: -p.x })); // the mirror image: a left hand, thumb to its left
  assert.ok(H.thumbLean(left, "l") < -30);
});

test("knuckle rotation: reads the same turn as the thumb, open hand or fist, and when the thumb is tucked or lost", () => {
  for (const deg of [-60, -30, 0, 25, 50, 80]) {
    const v = H.knuckleRot(thumbsUp(deg), "r");
    assert.ok(Math.abs(v - deg) < 8, `${deg}: ${v}`);
    for (const curl of [0, 0.5]) assert.ok(Math.abs(H.knuckleRot(thumbsUp(deg, curl), "r") - v) < 0.5, `curl ${curl}`);
  }
  const lost = thumbsUp(30); for (const i of [1, 2, 3, 4]) lost[i] = { ...lost[9] }; // thumb folded in or not found
  assert.equal(H.thumbRot(lost, "r"), null);
  assert.ok(Math.abs(H.knuckleRot(lost, "r") - 30) < 8);
  assert.ok(Math.abs(H.knuckleRot(thumbsUp(40), "r") + H.knuckleRot(thumbsUp(40), "l")) < 0.01);
  assert.ok(H.knuckleLean(thumbsUp(-40), "r") > 30);
});

test("knuckle yaw: an upright hand turning like a key turns the knuckle line by the same angle", () => {
  const turned = (deg) => { const a = (deg * Math.PI) / 180; return hand().map((p) => P(p.x * Math.cos(a) - p.z * Math.sin(a), p.y, p.x * Math.sin(a) + p.z * Math.cos(a))); };
  const d = (a, b) => Math.abs(((H.knuckleYaw(turned(a)) - H.knuckleYaw(turned(b)) + 540) % 360) - 180);
  assert.ok(Math.abs(d(40, 0) - 40) < 1); assert.ok(Math.abs(d(-30, 0) - 30) < 1);
});

// A hand somewhere in the picture, with the tracker's name for it.
const named = (label, x) => { const W = hand(); return { world: W, lm: W.map((p) => ({ x: x + p.x, y: 0.5 + p.y })), label }; };
test("side lock: takes the trained hand, never the other, and one wrong name doesn't lose it", () => {
  const lock = H.sideLock("r"), R0 = named("Right", 0.3), L0 = named("Left", 0.7);
  assert.equal(lock.pick([L0, R0], 1, 0), R0);
  for (let i = 1; i < 10; i++) assert.equal(lock.pick([L0, R0], 1, i / 15), R0);
  const wrongName = named("Left", 0.3); // the same hand, misnamed for a moment
  assert.equal(lock.pick([wrongName], 1, 0.7), wrongName); assert.equal(lock.wrong, false);
  // only the other hand, for good: turned away
  const other = H.sideLock("r"); let got; for (let i = 0; i < 12; i++) got = other.pick([L0], 1, i / 15);
  assert.equal(got, null); assert.equal(other.wrong, true);
  assert.equal(other.pick([L0, R0], 1, 0.9), R0); // the right one comes into view
});

test("wave: tipping at the wrist counts, leaning the whole forearm doesn't", () => {
  const at = (deg, lean = 0) => {
    const a = (deg + lean) * Math.PI / 180, l = lean * Math.PI / 180, wx = 0.5 - Math.sin(l) * 0.26, lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    lm[0] = { x: wx, y: 0.6 }; lm[9] = { x: wx - Math.sin(a) * 0.09, y: 0.6 - Math.cos(a) * 0.09 }; return { lm };
  };
  let st = {}; H.wave(at(0), 1, st, 0);
  assert.ok(Math.abs(H.wave(at(20), 1, st, 0.1) - 20) < 2); assert.ok(Math.abs(H.wave(at(-20), 1, st, 0.2) + 20) < 2);
  st = {}; H.wave(at(0), 1, st, 0); assert.ok(Math.abs(H.wave(at(0, 15), 1, st, 0.1)) < 3);
});

test("pointing at the camera: right and up are +, and side-on is noticed", () => {
  const point = (x, y) => { const a = x * Math.PI / 180, b = y * Math.PI / 180; return hand().map((p) => { const along = -p.y; return P(p.x - Math.sin(a) * along, -Math.sin(b) * along, -Math.cos(a) * Math.cos(b) * along); }); };
  const right = H.pointing(point(15, 0)), up = H.pointing(point(0, 15)), none = H.pointing(point(0, 0));
  assert.ok(right.x - none.x > 11 && Math.abs(right.y - none.y) < 3); assert.ok(up.y - none.y > 11 && Math.abs(up.x - none.x) < 3);
  assert.ok(none.aim > 0.9); assert.ok(H.pointing(hand()).aim < 0.3);
});

// ---- Which fingers (HandMeasure.fingers): each exercise counts only with the fingers its instructions name.
// The index and middle tips lie about 2.5 cm apart side by side in this hand, as in a real one, so a thumb on one tip
// is within reach of the other: that is how a Tripod Pinch used to count with the thumb and middle finger alone.
const along = (A, B, k) => P(A.x + (B.x - A.x) * k, A.y + (B.y - A.y) * k, (A.z || 0) + ((B.z || 0) - (A.z || 0)) * k);
function tripodHand(side = 0.011) { // thumb, index and middle tips at the corners of a small triangle
  const W = hand({ curl: 0.3 }), c = along(W[8], W[12], 0.5);
  W[8] = P(c.x - side / 2, c.y, c.z); W[12] = P(c.x + side / 2, c.y, c.z); W[4] = P(c.x, c.y + side * 0.87, c.z);
  return W;
}
const fit = (kind, W) => { const r = H.fingers(kind, W); return r && { ok: r.ok, why: r.why }; }; // the gaps (r.d) are for the debug readout

test("fingers, Tripod Pinch: thumb, index and middle together count; two of them alone don't", () => {
  assert.deepEqual(fit("tripod", tripodHand()), { ok: true, why: null });
  const onTip = hand({ thumbTo: (W) => W[8] }); onTip[12] = P(onTip[8].x + 0.008, onTip[8].y, 0); // middle tucked against the pinch
  assert.equal(fit("tripod", onTip).ok, true);
  // the reported case: thumb on the middle tip, index straight beside it
  const thumbMiddle = hand({ thumbTo: (W) => W[12] });
  assert.ok(H.tripodGap(thumbMiddle) < 40, "close enough for the old pencil line");
  assert.deepEqual(fit("tripod", thumbMiddle), { ok: false, why: "index" });
  assert.deepEqual(fit("tripod", hand({ thumbTo: (W) => W[8] })), { ok: false, why: "middle" });
  assert.equal(fit("tripod", hand()).ok, false); // open hand
  assert.deepEqual(fit("tripod", tripodHand(0.05)), { ok: false, why: "apart" }); // near each other, not at one point
});

test("fingers, Fingertip Pinch: thumb to index tip only; the middle finger instead, or as well, doesn't count", () => {
  assert.deepEqual(fit("tip", hand({ thumbTo: (W) => W[8] })), { ok: true, why: null });
  assert.deepEqual(fit("tip", hand({ thumbTo: (W) => W[12] })), { ok: false, why: "swap" });
  assert.deepEqual(fit("tip", tripodHand()), { ok: false, why: "middle" });
  assert.deepEqual(fit("tip", hand()), { ok: false, why: "far" });
  // a plain tip pinch isn't a tripod pinch, and a tight tripod isn't a plain tip pinch
  for (const W of [hand({ thumbTo: (W) => W[8] }), tripodHand(), tripodHand(0.02), hand({ thumbTo: (W) => W[12] })]) assert.ok(!(fit("tip", W).ok && fit("tripod", W).ok));
});

test("fingers, Key Pinch: thumb on the side of the index finger; on its tip or on the middle finger doesn't count", () => {
  const key = hand({ curl: 0.5, thumbTo: (W) => P(W[6].x - 0.008, W[6].y, W[6].z) });
  assert.deepEqual(fit("key", key), { ok: true, why: null });
  assert.deepEqual(fit("key", hand({ curl: 0.5, thumbTo: (W) => W[8] })), { ok: false, why: "tip" });
  assert.deepEqual(fit("key", hand({ curl: 0.5, thumbTo: (W) => P(W[10].x + 0.008, W[10].y, W[10].z) })), { ok: false, why: "middle" });
  assert.deepEqual(fit("key", hand({ curl: 0.5 })), { ok: false, why: "far" });
});

test("fingers, Grip: all four fingers bend, a half fist too; one finger left straight doesn't count", () => {
  const curls = (o) => { const W = hand({ curl: 1 }); for (const [k, c] of Object.entries(o)) { const one = hand({ curl: c }); for (let j = 0; j < 4; j++) W[+k + j] = one[+k + j]; } return W; };
  assert.equal(fit("open", hand({ curl: 1 })).ok, true);
  assert.equal(fit("open", hand({ curl: 0.6 })).ok, true);
  assert.equal(fit("open", curls({ 17: 0.7 })).ok, true); // the little finger a bit behind
  assert.deepEqual(fit("open", curls({ 5: 0 })), { ok: false, why: "index" });
  assert.deepEqual(fit("open", curls({ 13: 0.1 })), { ok: false, why: "ring" });
});

// Feed hand poses: [W, seconds] at 20 readings a second, with the score and the finger check the camera sends.
function runHand(ctr, kind, seq) { for (const [W, s] of seq) for (let k = 0; k < Math.round(s * 20); k++) ctr.feed(H.read(kind, { world: W }), 0.05, H.fingers(kind, W)); return ctr; }

test("grip counter with the finger check: the wrong fingers never count, even after the range is learned from them", () => {
  const open = hand(), thumbMiddle = hand({ thumbTo: (W) => W[12] }), good = tripodHand();
  const c = H.gripCounter({ minSpan: 24, hold: 1 });
  runHand(c, "tripod", [[open, 1], [thumbMiddle, 2], [open, 1], [thumbMiddle, 2], [open, 1]]);
  assert.equal(c.ready, true); assert.equal(c.count, 0); assert.equal(c.wrong, 2);
  runHand(c, "tripod", [[thumbMiddle, 0.8]]);
  assert.equal(c.miss, "index"); // what the game says while it waits
  runHand(c, "tripod", [[good, 1.5], [open, 1]]);
  assert.equal(c.count, 1); assert.equal(c.miss, null);
});

test("grip counter with the finger check: a moment's flicker keeps the rep, fingers that stay wrong lose it", () => {
  const open = hand(), good = tripodHand(), off = hand({ thumbTo: (W) => W[12] });
  const c = H.gripCounter({ minSpan: 24, hold: 1 });
  runHand(c, "tripod", [[open, 1], [good, 1.5], [open, 1]]); // learns and counts
  assert.equal(c.count, 1);
  runHand(c, "tripod", [[good, 0.7], [off, 0.2], [good, 0.7], [open, 1]]); // tracker flicker
  assert.equal(c.count, 2);
  runHand(c, "tripod", [[good, 0.6], [off, 1], [open, 1]]); // the index drifts away and stays away
  assert.equal(c.count, 2); assert.equal(c.wrong, 1);
  // without a finger check (older callers) it counts as before
  const plain = H.gripCounter({ minSpan: 24, hold: 1 });
  for (const [W, s] of [[open, 1], [off, 1.5], [open, 1]]) for (let k = 0; k < s * 20; k++) plain.feed(H.read("tripod", { world: W }), 0.05);
  assert.equal(plain.count, 1);
});

// ---- Tripod Pinch on a hand shaped like a real one (Dec 26 2026: the first limits missed real three-finger pinches).
// Fingers bend toward the camera at the knuckle, middle and last joints (degrees); bones 4.5, 2.5 and 2 cm.
function realHand(bend = {}) {
  const W = Array.from({ length: 21 }, () => P(0, 0));
  for (const k of [5, 9, 13, 17]) {
    const [a1, a2, a3] = bend[k] || [0, 0, 0], L = [0.045, 0.025, 0.02]; W[k] = KNUCKLE[k];
    let y = KNUCKLE[k].y, z = 0, a = 0;
    [a1, a2, a3].forEach((ang, j) => { a += (ang * Math.PI) / 180; y -= L[j] * Math.cos(a); z -= L[j] * Math.sin(a); W[k + j + 1] = P(KNUCKLE[k].x, y, z); });
  }
  W[1] = P(-0.03, -0.02); W[2] = P(-0.05, -0.04); W[3] = P(-0.06, -0.06); W[4] = P(-0.065, -0.08);
  return W;
}
const BENT = [45, 60, 20], STRAIGHT = [0, 5, 0], RELAXED = [10, 15, 5], TUCKED = [60, 90, 40];
const shift = (p, x, y, z) => P(p.x + x, p.y + y, p.z + z);
const between = (A, B) => P((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
function pinch(index, middle, thumbAt) { const W = realHand({ 5: index, 9: middle, 13: TUCKED, 17: TUCKED }); W[4] = thumbAt(W); return W; }
const realTripods = {
  "tips meeting in the middle": pinch(BENT, BENT, (W) => shift(between(W[8], W[12]), 0, 0.012, 0.005)),
  "thumb nearer the index": pinch(BENT, BENT, (W) => shift(W[8], -0.003, 0.012, 0.004)),
  "thumb nearer the middle": pinch(BENT, BENT, (W) => shift(W[12], -0.003, 0.012, 0.004)),
  "loose, tips 3 to 3.5 cm apart": pinch([35, 50, 15], [40, 55, 15], (W) => shift(between(W[8], W[12]), 0, 0.028, 0.01)),
};
const twoFingers = {
  "thumb and middle, index straight": [pinch(STRAIGHT, BENT, (W) => shift(W[12], 0, 0.01, 0)), "index"],
  "thumb and middle, index relaxed": [pinch(RELAXED, BENT, (W) => shift(W[12], 0, 0.01, 0)), "index"],
  "thumb and middle, index curled into the palm": [pinch([80, 100, 60], BENT, (W) => shift(W[12], 0, 0.01, 0)), "index"],
  "thumb and index, middle straight": [pinch(BENT, STRAIGHT, (W) => shift(W[8], 0, 0.01, 0)), "middle"],
  "thumb and index, middle relaxed": [pinch(BENT, RELAXED, (W) => shift(W[8], 0, 0.01, 0)), "middle"],
};

test("Tripod Pinch on a real-shaped hand: three fingers count, loosely held too; two fingers never do", () => {
  for (const [name, W] of Object.entries(realTripods)) assert.equal(fit("tripod", W).ok, true, name);
  for (const [name, [W, why]] of Object.entries(twoFingers)) assert.deepEqual(fit("tripod", W), { ok: false, why }, name);
  assert.equal(fit("tripod", realHand()).ok, false);
});

// The camera's wobble: about 2 mm across the picture and 6 mm in depth per point, every reading.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const wobble = (W) => W.map((p) => P(p.x + rnd() * 0.002, p.y + rnd() * 0.002, p.z + rnd() * 0.006));
function runShaky(ctr, seq) { for (const [W, s] of seq) for (let k = 0; k < Math.round(s * 20); k++) { const w = wobble(W); ctr.feed(H.read("tripod", { world: w }), 0.05, H.fingers("tripod", w)); } return ctr; }

test("Tripod Pinch through the camera's wobble: each real pinch held 2 s counts, two-finger pinches never do", () => {
  for (const [name, W] of Object.entries(realTripods)) {
    const c = H.gripCounter({ minSpan: 24, hold: 2 });
    runShaky(c, [[realHand(), 1], [W, 2.5], [realHand(), 1], [W, 2.5], [realHand(), 1], [W, 2.5], [realHand(), 1]]);
    assert.equal(c.count, 3, name);
  }
  for (const [name, [W]] of Object.entries(twoFingers)) {
    const c = H.gripCounter({ minSpan: 24, hold: 1 });
    runShaky(c, [[realHand(), 1], [W, 2], [realHand(), 1], [W, 2], [realHand(), 1]]);
    assert.equal(c.count, 0, name);
  }
});

// ---- Tripod Pinch from the picture (Dec 26 2026): the check uses the flat camera picture, scaled to the hand's size,
// so the tracker's wobbly depth and the hand's distance from the camera don't change it.
const picture = (W, { at = [0.5, 0.5], scale = 1, depthNoise = 0 } = {}) => ({
  world: W.map((p) => P(p.x, p.y, p.z + (depthNoise ? rnd() * depthNoise : 0))),
  lm: W.map((p) => ({ x: at[0] + (p.x * scale * 9) / 16, y: at[1] + p.y * scale, z: p.z })), // 16:9 picture
});
test("Tripod Pinch from the picture: depth wobble and distance from the camera change nothing", () => {
  for (const [name, W] of Object.entries(realTripods)) for (const scale of [0.7, 1, 2.2]) {
    const h = picture(W, { scale, depthNoise: 0.03 }); // 3 cm of depth wobble: far more than a real camera's
    assert.equal(H.fingers("tripod", h.world, h, 16 / 9).ok, true, `${name} x${scale}`);
  }
  for (const [name, [W, why]] of Object.entries(twoFingers)) for (const scale of [0.7, 2.2]) {
    const h = picture(W, { scale, depthNoise: 0.03 });
    assert.equal(H.fingers("tripod", h.world, h, 16 / 9).why, why, `${name} x${scale}`);
  }
  // the score the counter uses reads the same near and far, and from the picture
  const W = realTripods["loose, tips 3 to 3.5 cm apart"];
  assert.ok(Math.abs(H.read("tripod", picture(W, { scale: 0.7 }), 16 / 9) - H.read("tripod", picture(W, { scale: 2 }), 16 / 9)) < 0.5);
  assert.ok(Math.abs(H.read("tripod", picture(W), 16 / 9) - H.read("tripod", { world: W })) < 0.5);
  // the gaps come back for the debug readout
  const d = H.fingers("tripod", W).d;
  assert.ok(d && d.ti > 0 && d.tm > 0 && d.im > 0);
});

// ---- Fingertip Pinch and Key Pinch from the picture (Dec 30 2026): judged like Tripod Pinch, in the flat camera
// picture scaled to the hand's size, so depth wobble at the fingertips and the distance from the camera change nothing.
test("Fingertip and Key Pinch from the picture: depth wobble and distance change nothing", () => {
  const tip = hand({ thumbTo: (W) => W[8] }), key = hand({ curl: 0.5, thumbTo: (W) => P(W[6].x - 0.008, W[6].y, W[6].z) });
  const swap = hand({ thumbTo: (W) => W[12] }), keyTip = hand({ curl: 0.5, thumbTo: (W) => W[8] });
  for (const scale of [0.7, 1, 2.2]) {
    const pic = (W) => picture(W, { scale, depthNoise: 0.03 });
    let h = pic(tip); assert.equal(H.fingers("tip", h.world, h, 16 / 9).ok, true, `tip x${scale}`);
    h = pic(swap); assert.equal(H.fingers("tip", h.world, h, 16 / 9).why, "swap", `swap x${scale}`);
    h = pic(hand()); assert.equal(H.fingers("tip", h.world, h, 16 / 9).why, "far", `far x${scale}`);
    h = pic(key); assert.equal(H.fingers("key", h.world, h, 16 / 9).ok, true, `key x${scale}`);
    h = pic(keyTip); assert.equal(H.fingers("key", h.world, h, 16 / 9).why, "tip", `key on tip x${scale}`);
  }
  // the counter's score reads the same near and far
  assert.ok(Math.abs(H.read("tip", picture(hand(), { scale: 0.7 }), 16 / 9) - H.read("tip", picture(hand(), { scale: 2 }), 16 / 9)) < 0.5);
  assert.ok(Math.abs(H.read("key", picture(hand(), { scale: 0.7 }), 16 / 9) - H.read("key", picture(hand(), { scale: 2 }), 16 / 9)) < 0.5);
  // and a pinch held through 3 cm of depth wobble counts every time
  const c = H.gripCounter({ minSpan: 28, hold: 1 });
  for (const [W, s] of [[hand(), 1], [tip, 1.6], [hand(), 1], [tip, 1.6], [hand(), 1]]) for (let k = 0; k < s * 20; k++) {
    const h = picture(wobble(W), { depthNoise: 0.03 }); c.feed(H.read("tip", h, 16 / 9), 0.05, H.fingers("tip", h.world, h, 16 / 9));
  }
  assert.equal(c.count, 2);
});

test("key turn from the picture: an upright hand turning like a key reads its turn, depth wobble changes nothing", () => {
  const turned = (deg) => { const a = (deg * Math.PI) / 180; return hand().map((p) => P(p.x * Math.cos(a) - p.z * Math.sin(a), p.y, p.x * Math.sin(a) + p.z * Math.cos(a))); };
  const st = {};
  assert.ok(H.knuckleTurn(picture(turned(0), { depthNoise: 0.03 }), 16 / 9, st) < 1);
  for (const deg of [20, 35, 50]) assert.ok(Math.abs(H.knuckleTurn(picture(turned(deg), { depthNoise: 0.03 }), 16 / 9, st) - deg) < 3, `${deg}`);
  // near or far from the camera, the same
  assert.ok(Math.abs(H.knuckleTurn(picture(turned(35), { scale: 2 }), 16 / 9, st) - 35) < 3);
});

test("grip counter: resting the hand open for a minute doesn't send the game back to learning", () => {
  const c = H.gripCounter({ minSpan: 28, hold: 0.5 });
  const feed = (v, s) => { for (let k = 0; k < s * 20; k++) c.feed(v, 0.05); };
  feed(70, 1); feed(10, 1); feed(70, 1); // learn the range, one pinch
  assert.equal(c.count, 1);
  feed(70, 60); // a minute's rest, hand open
  assert.equal(c.ready, true);
  feed(10, 1); feed(70, 1);
  assert.equal(c.count, 2);
});
