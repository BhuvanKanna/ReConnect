// Unit tests for the seated hip drivers in js/camlegs.js (run: node --test "tests/*.test.js").
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = { RC: { exercise: () => null } };
require("../js/camlegs.js");
const L = global.window.RC.CamLegs;

test("Seated March: someone sitting back in the chair (hip 103 at rest) still gets every knee lift counted", () => {
  const d = L.driver(L.LEGS.march); let taps = 0, prev = 0, t = 0, n = 0;
  const seq = []; const hold = (l, r, k) => { for (let i = 0; i < k; i++) { const j = (n++ % 3) * 0.01; seq.push([l + j, r + j]); } };
  hold(103, 103, 30);
  for (let k = 0; k < 3; k++) { hold(103, 124, 15); hold(103, 104, 15); hold(124, 103, 15); hold(104, 103, 15); }
  for (const [l, r] of seq) { t += 0.05; const o = d(r, l, r, t, { amp: 30, level: 1 }); if (o.acc > 0 && prev === 0) taps++; prev = o.acc; }
  assert.equal(taps, 6);
});

test("Knee Lift Hold: a reclined sitting angle reads as rest, and the lift is measured from it", () => {
  const h = L.driver(L.LEGS.kneelift); let t = 0, o;
  for (let i = 0; i < 40; i++) { t += 0.05; o = h(103 + (i % 2) * 0.3, null, null, t, { amp: 30, level: 1, side: "right" }); }
  assert.ok(o.pitch < 30 * 0.25, `rest reads ${o.pitch}`);
  o = h(103 + 16, null, null, t + 0.05, { amp: 30, level: 1, side: "right" });
  assert.ok(Math.abs(o.pitch - 30 * 0.55) < 1.5, `a 16 degree lift reads ${o.pitch}`);
});
