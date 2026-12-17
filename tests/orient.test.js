// Absolute ("universal") pitch and roll in js/orient.js (run: node --test "tests/*.test.js")
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../js/orient.js");
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("universal frame: a phone resting 12 degrees off level reads 12, not 0", () => {
  const q = O.quat(30, 12, 0); // flat-ish, top edge up 12 degrees, any compass heading
  near(O.angles(q, O.frame(q, null, true)).pitch, 12);
  near(O.angles(q, O.frame(q)).pitch, 0); // the old "center" behaviour, for comparison
});

test("universal frame: tilting from there reads the true angle from level", () => {
  const f = O.frame(O.quat(0, 12, 0), null, true);
  near(O.angles(O.quat(0, 40, 0), f).pitch, 40);
  near(Math.abs(O.angles(O.quat(0, 0, -25), f).roll), 25, 1);
});

test("universal frame: upright phone zero is exactly upright", () => {
  const q = O.quat(0, 80, 0); // held upright, leaning 10 degrees back
  const f = O.frame(q, null, true);
  assert.equal(f.k, "y");
  near(Math.abs(O.angles(q, f).pitch), 10);
});
