// Unit tests for js/movedemo.js, the animated "Watch how" demos (run: node --test tests/)
const test = require("node:test");
const assert = require("node:assert/strict");

global.window = global.window || {};
window.RC = window.RC || {};
window.RC.esc = window.RC.esc || ((s) => String(s));
require("../js/guides.js");
require("../js/moveart.js");
require("../js/movedemo.js");
const RC = window.RC, D = RC.moveDemo;
const IDS = Object.keys(RC.GUIDES); // one guide per exercise (the smoke test checks that)

test("every exercise has a demo and a caption naming the body part and the motion", () => {
  assert.equal(IDS.length, 137);
  for (const id of IDS) {
    assert.ok(D.has(id), `${id} has a demo`);
    const lb = D.label(id, "right");
    assert.ok(lb && lb.part && lb.say && lb.say.length > 20, `${id} has a caption`);
    assert.ok(/[.!?]$/.test(lb.say), `${id}: the caption is a whole sentence`);
  }
});

test("every still picture's exercise has its words in the demo table", () => {
  for (const id of Object.keys(RC.moveArt.ART)) assert.ok(D.DEMO[id], `${id} in DEMO`);
});

test("frames draw cleanly all the way round, on both sides", () => {
  for (const id of IDS) {
    const T = D.totalOf(id);
    assert.ok(T > 2 && T < 20, `${id}: one loop is ${T}s`);
    for (const side of ["right", "left"]) for (let n = 0; n < 48; n++) {
      const f = D.frame(id, (T * n) / 48, { side });
      assert.ok(f.svg.length > 200, `${id} draws something`);
      assert.ok(!/NaN|undefined|Infinity/.test(f.svg), `${id} ${side} at ${n}/48`);
      assert.ok(typeof f.cap === "string" && f.cap.length, `${id} has a step caption`);
    }
  }
});

test("one-sided exercises are mirrored for the left side, the rest never are", () => {
  const flipped = (id, side) => D.frame(id, 1.2, { side }).svg.startsWith('<g transform="translate(240 0) scale(-1 1)">');
  for (const id of ["lift", "sideraise", "key", "wristbend", "kneeext", "grip", "clamshell"]) {
    assert.ok(D.sided(id), `${id} is one-sided`);
    assert.ok(flipped(id, "left") && !flipped(id, "right"), `${id} mirrors for left only`);
    assert.match(D.label(id, "left").part, /^Left /);
    assert.match(D.label(id, "right").part, /^Right /);
  }
  for (const id of ["lean", "twist", "neckturn", "bridge", "heelraise", "pairs", "saccades", "wheel"]) {
    assert.ok(!flipped(id, "left"), `${id} is not mirrored`);
    assert.doesNotMatch(D.label(id, "left").part, /^(Left|Right) /);
  }
});

test("a movement demo goes start, move and back again, and holds where the exercise holds", () => {
  const stages = (id) => { const T = D.totalOf(id), s = new Set(); for (let n = 0; n < 200; n++) s.add(D.frame(id, (T * n) / 200).stage); return s; };
  const lift = stages("lift"); // "Hold still until the green bar is full"
  for (const k of [0, 1, 2, 3]) assert.ok(lift.has(k), `lift has stage ${k}`);
  const curls = stages("curls"); // no hold in its steps
  assert.ok(curls.has(1) && curls.has(3) && !curls.has(2));
});

test("Hip Three-Way shows forward, out to the side and back as three clips", () => {
  const T = D.totalOf("hip3way"), seen = new Set();
  for (let n = 0; n < 120; n++) { const f = D.frame("hip3way", (T * n) / 120); seen.add(f.clip); assert.equal(f.clips, 3); }
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
});

test("the camera version draws no phone in the hand; the forearm turns show a thumbs-up fist", () => {
  const phone = "#1d2733"; // the phone's body colour in js/moveart.js
  assert.ok(!D.frame("lift", 2, { camera: true }).svg.includes(phone));
  assert.ok(D.frame("lift", 2, { camera: false }).svg.includes(phone));
  const fist = D.frame("key", 2, { camera: true }).svg;
  assert.ok(fist.includes('width="13" height="27"'), "the thumb of the fist");
});

test("forearm turns go the way the camera counts them", () => {
  // Turn the Key asks for palm up (supination): from a thumbs-up start the thumb turns out, to the patient's own side.
  // The fist is drawn as the patient sees it, so for a right hand the thumb tips to the picture's right (a positive
  // turn), and for a left hand the whole picture is mirrored.
  // the last fist drawn is the moving one (the first is the faded start pose)
  const turnAt = (id, t, side) => { const m = [...D.frame(id, t, { side }).svg.matchAll(/rotate\((-?[\d.]+) 120 98\)/g)].pop(); return m ? Number(m[1]) : null; };
  assert.ok(turnAt("key", 2.6, "right") > 60, "right hand: thumb out to the right");
  assert.ok(D.frame("key", 2.6, { side: "left" }).svg.startsWith('<g transform="translate(240 0) scale(-1 1)">'), "left hand: mirrored");
  // Pour the Tea pours one way, then the next cup the other way (the game alternates), so the demo shows both.
  const T = D.totalOf("pour"), seen = new Set();
  for (let n = 0; n < 200; n++) { const r = turnAt("pour", (T * n) / 200, "right"); if (r != null) seen.add(Math.sign(Math.round(r))); }
  assert.ok(seen.has(1) && seen.has(-1), "pour goes both ways");
});

test("Key Pinch adds the key turn as a second clip; Cup to Mouth faces you; circles really go round", () => {
  assert.equal(D.frame("keypinch", 0).clips, 2);
  const cup = D.frame("cupmouth", 2.5).svg;
  assert.ok(cup.includes("#e84a5a") && !cup.includes("#a77d53"), "the cup, and no chair seen from the side");
  // Trace It: the pointed-at dot goes all the way round the screen
  const T = D.totalOf("trace"), xs = [], ys = [];
  for (let n = 0; n < 60; n++) { const m = /<circle cx="([\d.]+)" cy="([\d.]+)" r="5" fill="#ef7d22"/.exec(D.frame("trace", (T * n) / 60).svg); if (m) { xs.push(+m[1]); ys.push(+m[2]); } }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 80 && Math.max(...ys) - Math.min(...ys) > 40, "a wide circle");
});

test("every demo shows where the screen is, with its camera, and the words are never mirrored", () => {
  const onScreen = (id) => D.DEMO[id].screen || id === "saccades" || id === "pursuits"; // played on the screen itself
  for (const id of IDS) {
    if (onScreen(id)) continue;
    for (const side of ["right", "left"]) for (const device of ["laptop", "phone"]) {
      const T = D.totalOf(id);
      for (const q of [0.1, 0.5, 0.9]) {
        const svg = D.frame(id, T * q, { side, camera: true, device }).svg;
        assert.ok(svg.includes(">Screen</text>"), `${id} ${side} ${device}: the screen is labelled`);
        assert.ok(svg.includes('fill="#2fa36b"') || svg.includes("#7fb0e8"), `${id}: the screen's glass or camera is drawn`);
        // a left-side demo is drawn inside a mirrored group; the label comes after it, so its words read normally
        if (side === "left" && svg.startsWith('<g transform="translate(240 0) scale(-1 1)">')) assert.ok(svg.lastIndexOf(">Screen</text>") > svg.lastIndexOf("</g>"), `${id}: label outside the mirror`);
      }
    }
  }
});

test("the screen sits where the camera setup puts it", () => {
  const sub = (id) => (/>(in front of you|at your side|low, at your side|at your feet|beside you|palm faces it)<\/text>/.exec(D.frame(id, 0.2, { camera: true }).svg) || [])[1];
  assert.equal(sub("sideraise"), "in front of you"); // Face the camera
  assert.equal(sub("lift"), "at your side"); // Turn sideways to the camera, exercising arm nearest it
  assert.equal(sub("heelraise"), "low, at your side"); // camera to your side, low down
  assert.equal(sub("kneerolls"), "at your feet"); // camera at your feet
  assert.equal(sub("grip"), "palm faces it"); // palm toward the camera
  assert.equal(sub("wristbend"), "at your side"); // side-on to the camera
  // a phone or tablet by itself is drawn as a propped-up phone, not a laptop
  assert.notEqual(D.frame("lift", 0.2, { camera: true, device: "phone" }).svg, D.frame("lift", 0.2, { camera: true }).svg);
});
