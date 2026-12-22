// Unit tests for js/camframe.js (run: node --test "tests/*.test.js").
// Cameras that zoom onto the face by themselves: asking the browser to stop, the platform tip, and when it shows.
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/camframe.js");

test("noFraming: asks for faceFraming off only when the browser offers it", () => {
  assert.deepEqual(F.noFraming({ faceFraming: [true, false] }), { faceFraming: false });
  assert.equal(F.noFraming({ faceFraming: [true] }), null, "framing that cannot be turned off");
  assert.equal(F.noFraming({ width: { min: 1, max: 1920 } }), null, "no framing control: the usual case");
  assert.equal(F.noFraming(null), null);
});

function fakeTrack(caps, start) {
  const settings = Object.assign({}, start);
  return {
    applied: [],
    getCapabilities: () => caps,
    getSettings: () => settings,
    async applyConstraints(c) { this.applied.push(c); for (const a of c.advanced || []) Object.assign(settings, a); },
  };
}

test("turnOff: turns framing off where it can, never throws", async () => {
  const t = fakeTrack({ faceFraming: [true, false] }, { faceFraming: true });
  assert.equal(await F.turnOff(t), "off");
  assert.deepEqual(t.applied, [{ advanced: [{ faceFraming: false }] }]);
  const stuck = fakeTrack({ faceFraming: [true] }, { faceFraming: true });
  assert.equal(await F.turnOff(stuck), "on"); assert.equal(stuck.applied.length, 0);
  assert.equal(await F.turnOff(fakeTrack({}, {})), "unknown");
  assert.equal(await F.turnOff(null), "unknown");
  const broken = { getCapabilities() { throw new Error("no"); } };
  assert.equal(await F.turnOff(broken), "unknown");
  const refuses = fakeTrack({ faceFraming: [true, false] }, { faceFraming: true });
  refuses.applyConstraints = async () => { throw new Error("OverconstrainedError"); };
  assert.equal(await F.turnOff(refuses), "on");
});

test("platform and tip wording", () => {
  assert.equal(F.platform({ userAgentData: { platform: "Windows" }, userAgent: "" }), "windows");
  assert.equal(F.platform({ platform: "Win32", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }), "windows");
  assert.equal(F.platform({ platform: "MacIntel", userAgent: "Mozilla/5.0 (Macintosh)" }), "mac");
  assert.equal(F.platform({ platform: "iPhone", userAgent: "Mozilla/5.0 (iPhone)" }), "ios");
  assert.equal(F.platform({ platform: "Linux x86_64", userAgent: "X11" }), "other");
  const w = F.tip("windows", "your right arm");
  assert.match(w, /Automatic framing/); assert.match(w, /Cameras/); assert.match(w, /your right arm/);
  assert.match(F.tip("mac", "you"), /Center Stage/);
  assert.match(F.tip("nope"), /automatic framing/);
});

test("faceSeen: nose and both eyes", () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0.9 }));
  assert.equal(F.faceSeen(lm, 0.5), true);
  lm[2].v = 0.1; assert.equal(F.faceSeen(lm, 0.5), false);
  assert.equal(F.faceSeen(null), false);
});

test("watch: face seen without the limb for 4 s shows the tip", () => {
  const w = F.watch({ after: 4, clear: 2 });
  for (let t = 0; t < 3.9; t += 0.25) assert.equal(w.update(t, { face: true, part: false }), false, "not yet at " + t);
  assert.equal(w.update(4.1, { face: true, part: false }), true);
  // The limb comes back: the tip stays a moment so it does not flicker, then goes.
  assert.equal(w.update(4.5, { face: true, part: true }), true);
  assert.equal(w.update(6.6, { face: true, part: true }), false);
});

test("watch: nobody in view, or a short gap, is not framing", () => {
  const w = F.watch({ after: 4 });
  for (let t = 0; t < 10; t += 0.5) assert.equal(w.update(t, { face: false, part: false }), false, "nobody there");
  const g = F.watch({ after: 4 });
  for (let t = 0; t < 20; t += 0.5) assert.equal(g.update(t, { face: true, part: t % 3 > 1 }), false, "limb drops out for under a second at a time");
});

test("watch: hand-only exercises (no face reading) wait longer, and OK keeps the tip away", () => {
  const w = F.watch({ after: 8 });
  assert.equal(w.update(0, { face: null, part: false }), false);
  assert.equal(w.update(7.5, { face: null, part: false }), false);
  assert.equal(w.update(8.1, { face: null, part: false }), true);
  w.dismiss();
  assert.equal(w.showing, false);
  assert.equal(w.update(20, { face: null, part: false }), false, "dismissed for this exercise");
});
