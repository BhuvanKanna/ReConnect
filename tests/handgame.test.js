// The grasp and pinch game (js/games/hand4.js) fed camera readings in Node, with the drawing left out: a close made
// with the wrong fingers is not counted and the game says what to change (run: node --test "tests/*.test.js").
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const HM = require("../js/handmeasure.js");

function load() {
  const defs = [];
  const RC = { clamp: (x, a, b) => Math.max(a, Math.min(b, x)), lerp: (a, b, k) => a + (b - a) * k, TAU: Math.PI * 2, T: {}, alpha: () => "", rr() {}, txt() {}, HandMeasure: HM,
    kit: { defineArt() {}, inRect: () => false }, exercise: () => null, register: (d) => defs.push(d), EXERCISES: defs, fmtTime: (s) => `${Math.round(s)} s` };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/games/hand4.js"), "utf8"), { window: { RC }, performance, Math });
  return (id) => defs.find((d) => d.id === id);
}
const P = (x, y, z = 0) => ({ x, y, z });
const KNUCKLE = { 5: P(-0.03, -0.085), 9: P(-0.005, -0.09), 13: P(0.018, -0.085), 17: P(0.038, -0.075) };
function hand({ curl = 0, thumbTo = null } = {}) { // the same right hand as tests/handmeasure.test.js
  const W = Array.from({ length: 21 }, () => P(0, 0));
  for (const k of [5, 9, 13, 17]) { const b = KNUCKLE[k]; W[k] = b; let y = b.y, z = 0, a = 0; for (let j = 1; j <= 3; j++) { a += (curl * Math.PI * 0.75) / 3 * (j === 1 ? 1.4 : 1); y -= 0.03 * Math.cos(a); z -= 0.03 * Math.sin(a); W[k + j] = P(b.x, y, z); } }
  W[1] = P(-0.035, -0.02); W[2] = P(-0.06, -0.035); W[3] = P(-0.08, -0.05); W[4] = P(-0.095, -0.065);
  if (thumbTo) W[4] = thumbTo(W);
  return W;
}
function tripodHand() { const W = hand({ curl: 0.3 }), c = P((W[8].x + W[12].x) / 2, W[8].y, W[8].z); W[8] = P(c.x - 0.0055, c.y, c.z); W[12] = P(c.x + 0.0055, c.y, c.z); W[4] = P(c.x, c.y + 0.0095, c.z); return W; }
// Play a sequence of [hand, seconds] at 20 readings a second, as js/camtrack.js sends them.
function play(def, seq, level = 1) {
  const G = def.make({ reps: 10, level, camera: true, side: "right" }), titles = new Set();
  for (const [W, s] of seq) for (let k = 0; k < s * 20; k++) { G.update(0.05, { hand: HM.read(def.read || READS[def.id], { world: W }), fit: HM.fingers(READS[def.id], W), turn: null }); titles.add(G.status().title); }
  return { reps: G.reps(), titles: [...titles], stats: G.stats() };
}
const READS = { grip: "open", tippinch: "tip", keypinch: "key", tripod: "tripod" };

test("Tripod Pinch: thumb and middle alone never count, and the game asks for the index finger", () => {
  const def = load()("tripod"), open = hand(), thumbMiddle = hand({ thumbTo: (W) => W[12] });
  const r = play(def, [[open, 1], [thumbMiddle, 2], [open, 1], [thumbMiddle, 2], [open, 1]]);
  assert.equal(r.reps, 0);
  assert.ok(r.titles.includes("Bring your index finger in too"), r.titles.join(" | "));
  assert.ok(r.stats.some(([k, v]) => k === "Not counted: other fingers" && v === "2"));
  assert.equal(play(def, [[open, 1], [tripodHand(), 1.5], [open, 1], [tripodHand(), 1.5], [open, 1]]).reps, 2);
});

test("Fingertip Pinch: the middle finger instead of the index doesn't count", () => {
  const def = load()("tippinch"), open = hand();
  const wrong = play(def, [[open, 1], [hand({ thumbTo: (W) => W[12] }), 1.5], [open, 1]]);
  assert.equal(wrong.reps, 0);
  assert.ok(wrong.titles.some((x) => /middle finger/.test(x)));
  assert.equal(play(def, [[open, 1], [hand({ thumbTo: (W) => W[8] }), 1.5], [open, 1]]).reps, 1);
});

test("Key Pinch: the thumb on the index tip doesn't count, on its side does", () => {
  const def = load()("keypinch"), open = hand({ curl: 0.5 });
  assert.equal(play(def, [[open, 1], [hand({ curl: 0.5, thumbTo: (W) => W[8] }), 1.5], [open, 1]]).reps, 0);
  assert.equal(play(def, [[open, 1], [hand({ curl: 0.5, thumbTo: (W) => P(W[6].x - 0.008, W[6].y, W[6].z) }), 1.5], [open, 1]]).reps, 1);
});

test("Grip & Release: a fist counts, a fist with the index left straight doesn't", () => {
  const def = load()("grip"), open = hand(), fist = hand({ curl: 1 }), pointing = hand({ curl: 1 });
  for (let j = 0; j < 4; j++) pointing[5 + j] = open[5 + j];
  const wrong = play(def, [[open, 1], [pointing, 1.5], [open, 1]]);
  assert.equal(wrong.reps, 0);
  assert.ok(wrong.titles.includes("Curl your index finger in too"), wrong.titles.join(" | "));
  assert.equal(play(def, [[open, 1], [fist, 1.5], [open, 1]]).reps, 1);
});

test("Tripod Pinch with ?debug=1: the readout draws the three gaps and the rule that fails", () => {
  const defs = [], drawn = [];
  const RC = { clamp: (x, a, b) => Math.max(a, Math.min(b, x)), lerp: (a, b, k) => a + (b - a) * k, TAU: Math.PI * 2, T: {}, alpha: () => "", rr() {}, txt: (g, s) => drawn.push(String(s)), HandMeasure: HM,
    kit: { defineArt() {}, inRect: () => false }, exercise: () => null, register: (d) => defs.push(d), EXERCISES: defs, fmtTime: (s) => `${Math.round(s)} s` };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/games/hand4.js"), "utf8"), { window: { RC }, performance, Math, location: { search: "?debug=1" } });
  const G = defs.find((d) => d.id === "tripod").make({ reps: 10, level: 1, camera: true, side: "right" });
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  const W = hand({ thumbTo: (W) => W[12] });
  G.update(0.05, { hand: HM.read("tripod", { world: W }), fit: HM.fingers("tripod", W) });
  G.draw(g, 1000, 700, null, 1);
  assert.ok(drawn.some((s) => /thumb-index \d+ +thumb-middle \d+ +index-middle \d+/.test(s)), drawn.join(" | "));
  assert.ok(drawn.some((s) => /^Fails: index/.test(s)), drawn.join(" | "));
});

test("Key Pinch, Medium: a jumpy turn reading alone doesn't finish the key; a real turn does", () => {
  const def = load()("keypinch"), open = hand({ curl: 0.5 }), key = hand({ curl: 0.5, thumbTo: (W) => P(W[6].x - 0.008, W[6].y, W[6].z) });
  const run = (turnAt) => {
    const G = def.make({ reps: 10, level: 2, camera: true, side: "right" }); let i = 0;
    for (const [W, s, turning] of [[open, 1], [key, 2.5, true], [open, 1]]) for (let k = 0; k < s * 20; k++, i++)
      G.update(0.05, { hand: HM.read("key", { world: W }), fit: HM.fingers("key", W), turn: turning ? turnAt(k) : 2 });
    return G.reps();
  };
  assert.equal(run((k) => (k % 9 === 4 ? 40 : 3)), 0); // a lone 40 degree reading now and then
  assert.equal(run((k) => Math.min(40, k * 1.5)), 1); // turned steadily to 40 degrees
});
