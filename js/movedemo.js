// Animated "Watch how" demos for the setup sheet: one short looping cartoon per exercise, like a little how-to
// video. The figure moves from the start pose to the end pose and back, the joint that does the work has an
// orange ring, an orange arrow shows the way, and a line under the picture names the body part and the motion
// in plain words ("Right elbow: bend it to bring the cup to your mouth"). Play, pause, replay and a slower speed.
//
// Movement exercises reuse the poses and views of js/moveart.js (ART), so the demo shows the same motion the
// still pictures did and the camera code measures. Shapes they don't have are drawn here:
//   fingers  a hand, palm toward you, for grips and pinches (each finger bends, the thumb reaches a target)
//   screen   a tablet with a finger tapping, for the games played by touch (one small scene per game)
//   eyes     a face under a screen, for the eye exercises (the head stays still, only the eyes move)
//   mirror, imagery, buttons, knifefork: the therapy sessions and the two-handed tasks
// On the affected side "left", one-sided exercises are drawn mirrored, so the moving limb is on that side.
// Pure string building: RC.moveDemo.frame(id, seconds, opts) gives one frame's SVG (unit-tested in Node);
// mount() runs it in the page.
(() => {
"use strict";
const RC = (window.RC = window.RC || {});
const MA = RC.moveArt, L = MA.lib, V = MA.V, ART = MA.ART;
const { C, D, P, add, f1, seg, circ, arc, turn, orbit, burst, circleArrow } = L;
const TAU = Math.PI * 2;
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const lerp = (a, b, k) => a + (b - a) * k;
const RING = "#ef7d22", GO = "#2fa36b", WARN = "#ef7d22", INK = "#25303b", SCREEN = "#f4f7f8", FRAME = "#1d2733";
const FONT = "Fredoka, Verdana, sans-serif";
const text = (x, y, s, size = 14, col = INK, w = 700, anchor = "middle") => `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${anchor}" dominant-baseline="central" font-size="${size}" font-weight="${w}" fill="${col}" font-family="${FONT}">${s}</text>`;
const rect = (x, y, w, h, r, fill, extra = "") => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${r}" fill="${fill}" ${extra}/>`;

// ---------------------------------------------------------------- what each exercise asks for
// p: the body part named in the caption ("shoulder" is said as "Right shoulder"; a part in capitals, like
// "Both feet", is said as written and never mirrored), say: the motion in plain words, j: the joint ringed
// (a point name from the view), k: the point whose path is dotted, path: same start and end pose, the motion
// is a wobble of these pose values ({ key: [size, times round, phase] }) while it moves.
const CIRCLE = (a, b, s = 12) => ({ [a]: [s, 1, 0], [b]: [s, 1, Math.PI / 2] });
const DEMO = {
  // arm and shoulder
  lift: { p: "shoulder", say: "Lift your arm up in front of you, as high as is OK. Keep it straight.", j: "sh", k: "hand" },
  sideraise: { p: "shoulder", say: "Lift your arm out to the side, up to shoulder height. Then lower it.", j: "sr", k: "hand" },
  scaption: { p: "shoulder", say: "Thumb up, lift your arm at an angle, between the front and the side.", j: "sr", k: "hand" },
  reach: { p: "shoulder", say: "Keep your arm out and point it at each target: up, down, left and right.", j: "sh", k: "hand", path: { sh: [26, 1, 0] } },
  cupmouth: { p: "elbow", say: "Bend your elbow to bring the cup to your mouth. Then put it back down.", j: "elbow", k: "hand" },
  shrugs: { p: "shoulder", say: "Lift your shoulder up toward your ear. Then let it drop.", j: "sr" },
  bladesqueeze: { p: "Both shoulder blades", say: "Pull both elbows back and squeeze your shoulder blades together.", j: "chest" },
  push: { p: "elbow", say: "Push your hand straight forward until your elbow is straight. Then bring it back.", j: "elbow", k: "hand" },
  scappunch: { p: "shoulder blade", say: "Keep your elbow straight. Push your fist forward from your shoulder blade, then let it come back.", j: "sh", k: "hand" },
  trace: { p: "shoulder", say: "Point your arm at the screen and draw the shape in the air.", j: "sh", k: "hand", path: CIRCLE("sh", "el", 12) },
  gate: { p: "shoulder", say: "Keep your elbow at your side. Swing your forearm out, like opening a gate, then back in.", j: "base", k: "hand" },
  paint: { p: "shoulder", say: "Move your whole arm up and down in big strokes, like painting a fence.", j: "sh", k: "hand" },
  moon: { p: "shoulder", say: "Move your arm slowly up and down to keep the lantern by the moon.", j: "sh", k: "hand" },
  stir: { t: ["Hand out, like holding a spoon", "Stir in circles"], p: "shoulder", say: "Make big circles with your arm, like stirring a pot.", j: "sh", k: "hand", path: CIRCLE("sh", "el", 10) },
  pendulum: { p: "shoulder", say: "Lean on the counter. Let your arm hang and swing it gently side to side.", j: "sr", k: "hand" },
  fruit: { p: "shoulder", say: "Move your arm left and right in front of you to catch the fruit.", j: "base", k: "hand" },
  quickreach: { p: "shoulder", say: "Start in the middle. Reach quickly toward each target, then come back to the middle.", j: "sh", k: "hand", path: { sh: [26, 2, 0] } },
  reachturn: { p: "shoulder", say: "Reach your arm up and forward. Then turn your hand, like opening a door.", j: "sh", k: "hand" },
  drawsword: { p: "shoulder", say: "Start with your hand by your other hip. Sweep your arm up and out to the side.", j: "sr", k: "hand" },
  bowling: { p: "shoulder", say: "Stand and swing your arm back, then forward, like rolling a ball.", j: "sh", k: "hand" },
  spotlight: { p: "shoulder", say: "Move your arm up or down to the target and hold it still there.", j: "sh", k: "hand" },
  pressdown: { p: "elbow", say: "Start with your hand up. Push down until your elbow is straight.", j: "elbow", k: "hand" },
  tennis: { p: "shoulder", say: "Swing your arm across in front of you one way, then the other way.", j: "base", k: "hand" },
  airplane: { p: "shoulder", say: "Lift your arm out to the side like a plane wing, and hold it there.", j: "sr", k: "hand" },
  // wrist and forearm
  pour: { t: ["Thumb up", "Tip it like a teapot"], p: "forearm", say: "Turn your forearm so your hand tips over, like pouring from a teapot. The next cup is the other way.", j: "c",
    frames: [{ rot: 0 }, { rot: 70 }, { rot: 0 }, { rot: -70 }], arrow: () => turn(P(120, 92), 64, -160, -20, true) },
  lock: { t: ["Thumb up", "Turn one way, then back"], p: "forearm", say: "Turn your forearm one way, then the other way, like turning a dial.", j: "c" },
  maze: { p: "wrist", say: "Rest your forearm. Tip your hand up and down at the wrist.", j: "w", k: "tip" },
  wristbend: { p: "wrist", say: "Rest your forearm with your hand past the edge. Bend your wrist up, then down.", j: "w", k: "tip" },
  wiper: { p: "wrist", say: "Hold your hand up, palm to the camera. Tip it side to side, like a car wiper.", j: "w", k: "tip" },
  steady: { p: "wrist", say: "Rest your forearm and keep your hand flat and still.", j: "w" },
  key: { p: "forearm", say: "Start with your thumb on top. Turn your forearm until your palm faces up.", j: "c" },
  drawbridge: { p: "wrist", say: "Rest your forearm. Lift your hand up at the wrist and hold it there.", j: "w", k: "tip" },
  wheel: { p: "Both hands", say: "Hold your hands like on a steering wheel. Turn left, then right.", j: "c" },
  wristcircle: { p: "wrist", say: "Point your hand at the camera and draw circles with it.", j: "c", path: { _dx: [14, 1, 0], _dy: [14, 1, Math.PI / 2] } },
  water: { p: "wrist", say: "Rest your forearm. Move your hand to the side at the wrist, like tipping a watering can.", j: "w", k: "tip" },
  jar: { p: "forearm", say: "Twist your forearm back and forth, like opening a jar lid.", j: "c" },
  scoophold: { p: "wrist", say: "Rest your forearm with your hand past the edge. Bend your wrist down and hold it.", j: "w", k: "tip" },
  fill: { t: ["Fist upright", "Tip it to pour"], p: "forearm", say: "Hold your fist upright. Turn your forearm to tip it, like pouring from a jug.", j: "c" },
  soup: { p: "forearm", say: "Turn your hand to scoop. Then bend your elbow to bring it to your mouth.", j: "elbow", k: "hand" },
  sail: { t: ["Thumb up", "Turn left and right"], p: "forearm", say: "Turn your forearm left and right to steer the boat.", j: "c" },
  shake: { p: "forearm", say: "Hold your hand out and shake it up and down quickly.", j: "elbow", k: "hand", path: { el: [16, 3, 0] } },
  // trunk, neck and legs
  lean: { p: "Body", say: "Lean your body to the side toward the target. Then sit up straight.", j: "hip", k: "head" },
  twist: { p: "Body", say: "Sit tall. Turn your shoulders and head to look to the side, then to the other side.", j: "c" },
  sit2stand: { p: "Legs", say: "Lean forward, push through your feet and stand up. Then sit down slowly.", j: "hip", k: "hip" },
  balance: { p: "Whole body", say: "Stand tall and stay very still. Hold the counter if you need to.", j: "hip" },
  march: { p: "Hips", say: "Lift one knee up, then put it down. Then lift the other knee.", j: "hip", k: "knee" },
  floor: { p: "Body", say: "Lean forward and down toward the floor. Then sit back up.", j: "hip", k: "head" },
  sidereach: { p: "Body", say: "Reach your arm out to the side and lean with it. Then come back.", j: "hip", k: "hand" },
  rock: { p: "Body", say: "Lean forward, then lean back, slowly.", j: "hip", k: "head" },
  trunkcircle: { p: "Body", say: "Move your upper body round in a slow circle.", j: "hip", k: "head", path: { tr: [15, 1, 0], tl: [0.11, 1, Math.PI / 2] } },
  kneeext: { p: "knee", say: "Straighten your knee to lift your foot up. Then lower it.", j: "knee", k: "foot" },
  kneeout: { p: "hip", say: "Move your knee out to the side. Then bring it back in.", j: "hipR", k: "knee" },
  foottilt: { p: "ankle", say: "Keep your heel down. Lift your toes up, then put them down.", j: "ank", k: "toe" },
  ankletrace: { p: "ankle", say: "Keep your heel down. Tip your foot up and down to steer.", j: "ank", k: "toe", path: { f: [16, 1, 0] } },
  toetap: { p: "knee", say: "Tap your foot forward, then bring it back.", j: "knee", k: "foot" },
  bridge: { p: "Hips", say: "Lie on your back with your knees bent. Lift your hips up, then lower them.", j: "hip", k: "hip" },
  standshift: { p: "Whole body", say: "Stand tall. Move your weight onto one foot, then onto the other.", j: "hip", k: "head" },
  minisquat: { p: "Both knees", say: "Hold on. Bend your knees a little, like starting to sit. Hold, then stand up.", j: "knee", k: "hip" },
  leanhold: { p: "Body", say: "Lean forward from your hips and hold it.", j: "hip", k: "head" },
  crossreach: { p: "Body", say: "Turn your body to the side, then come back to the middle.", j: "c" },
  neckturn: { p: "Neck", say: "Turn your head to one side, then the other. Keep your shoulders still.", j: "c" },
  nod: { p: "Neck", say: "Look up, then look down, slowly.", j: "neck", k: "head" },
  gaze: { p: "Neck", say: "Keep your eyes on the star while you turn your head side to side.", j: "c" },
  eartilt: { p: "Neck", say: "Tip your head so your ear goes toward your shoulder. Then come back up.", j: "neck", k: "head" },
  sidebendhold: { p: "Body", say: "Lean to the side and hold it.", j: "hip", k: "head" },
  kneelift: { p: "hip", say: "Lift your knee up and hold it there.", j: "hip", k: "knee" },
  penalty: { p: "knee", say: "Kick your foot forward by straightening your knee.", j: "knee", k: "foot" },
  anklecircles: { p: "ankle", say: "Keep your heel down and draw circles with your toes.", j: "ank", k: "toe", path: { f: [12, 1, 0] } },
  anklerock: { p: "ankle", say: "Roll your foot onto its outside edge, then onto its inside edge.", j: "c" },
  gaspedal: { p: "ankle", say: "Keep your heel down. Press your toes down like a car pedal, then lift them.", j: "ank", k: "toe" },
  cycling: { p: "Legs", say: "Move your legs round and round, like pedalling a bike.", j: "knee", k: "ankle", path: { th: [10, 1, 0], kn: [18, 1, Math.PI / 2] } },
  sidelegs: { p: "hip", say: "Lie on your side. Lift your top leg up, then lower it.", j: "hipR", k: "foot" },
  clamshell: { p: "hip", say: "Lie on your side, knees bent. Open your top knee, keep your feet together.", j: "hipR", k: "knee" },
  slr: { p: "hip", say: "Lie on your back. Keep your leg straight and lift it up. Then lower it.", j: "hip", k: "foot" },
  heelslide: { p: "knee", say: "Lie on your back. Slide your heel toward you to bend your knee, then slide it back.", j: "knee", k: "ankle" },
  kneecurl: { p: "knee", say: "Stand and hold on. Bend your knee to lift your heel behind you.", j: "knee", k: "foot" },
  hip3way: { p: "hip", say: "Stand and hold on. Swing your straight leg forward, out to the side, then back.", j: "hip", k: "foot" },
  kneerolls: { p: "Both knees", say: "Lie on your back, knees bent. Roll both knees to one side, then the other.", j: "base", k: "k" },
  slalom: { p: "Whole body", say: "Stand tall. Move your weight left and right, like skiing.", j: "hip", k: "head" },
  chestup: { p: "Body", say: "Sit up tall and lift your chest. Then relax.", j: "hip", k: "head" },
  heelraise: { p: "Both feet", say: "Hold on. Lift your heels up off the floor, then put them down.", j: "toe", k: "heel" },
  anklepump: { p: "Feet", say: "Point your toes up toward you, then point them down.", j: "ank", k: "toe" },
  // brain games played by moving the hand
  simon: { p: "wrist", say: "Rest your hand flat. Tip it toward each flower, in the same order.", j: "w", k: "tip", path: { w: [24, 1, 0] } },
  sort: { t: ["Thumb up", "Turn left or right"], p: "forearm", say: "Turn your forearm left or right toward the right basket.", j: "c" },
};
// Hip Three-Way: three short clips, forward (side view), out to the side (front view), back (side view).
const HIP3 = [
  { v: "side", a: L.standing({}), b: L.standing({ th: 32, kn: 4 }), t: ["Stand tall, hold on", "Forward"], arrow: orbit("hip", "foot", 12), props: () => L.counter(178, 46), j: "hip", k: "foot" },
  { v: "front", a: L.standF({}), b: L.standF({ lo: 28 }), t: ["Stand tall, hold on", "Out to the side"], arrow: (A, B) => arc(A.pts.foot, B.pts.foot, 14), props: () => L.counter(14, 40), j: "hipR", k: "foot" },
  { v: "side", a: L.standing({}), b: L.standing({ th: -22, kn: -4 }), t: ["Stand tall, hold on", "Back"], arrow: orbit("hip", "foot", 12), props: () => L.counter(178, 46), j: "hip", k: "foot" },
];

// ---------------------------------------------------------------- poses in between
const DEF = { side: { tr: 0, hd: 0, pa: 0, pro: 0, fsh: 15, fel: 75, ft: 90 }, front: { tr: 0, hd: 0, ko: 0, shift: 0, lo: 0, lift: 0, rot: 0, ra: 8, la: 8, tl: 1, ru: 1, rf: 1 },
  top: { tw: 0, hd: 0 }, hand: { rot: 0 }, wrist: { w: 0 }, wtop: { w: 0 }, palm: { w: 0 }, foot: { f: 90 }, footf: { roll: 0 }, knees: { roll: 0 }, fingers: { i: 0, m: 0, r: 0, l: 0, ball: 0 }, hside: { i: 0, m: 0, r: 0, l: 0, ball: 0 } };
function norm(v, p) {
  const o = Object.assign({ _dx: 0, _dy: 0 }, DEF[v] || {}, p);
  if (v === "side") { if (o.fth == null) o.fth = o.th; if (o.fkn == null) o.fkn = o.kn; if (o.fft == null) o.fft = o.ft; }
  if (v === "front") { if (o.re == null) o.re = o.ra; if (o.le == null) o.le = o.la; }
  return o;
}
function mix(a, b, k) {
  const o = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[key], y = b[key];
    if (typeof x === "number" && typeof y === "number") o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y)) o[key] = x.map((n, i) => lerp(n, y[i], k));
    else o[key] = (k < 0.5 ? x : y) ?? x ?? y;
  }
  return o;
}
function wobble(p, path, u) {
  const o = Object.assign({}, p);
  for (const [key, [amp, n, ph]] of Object.entries(path)) o[key] = (o[key] || 0) + amp * (Math.sin(TAU * n * u + ph) - Math.sin(ph));
  return o;
}

// ---------------------------------------------------------------- the hand, palm toward you (right hand: thumb on your right)
// i m r l: how far the index, middle, ring and little finger bend (0 straight, 1 all the way), curl: "fist"
// (all three knuckles), "hook" (big knuckles stay straight), "pinch" (a soft bend); tx ty: the thumb tip;
// tt + th: where the thumb goes ("i" "m" "r" "l" fingertip, "side" of the index finger, "fold" across the
// fingers, "tri" where index and middle meet) and how far (0..1), worked out into tx ty before blending.
const FING = [["i", 131, 42, 5], ["m", 116, 46, 0], ["r", 101, 42, -4], ["l", 87, 34, -9]];
const CURL = { fist: [88, 100, 60], hook: [0, 104, 84], pinch: [34, 44, 24], tri: [40, 40, 20] };
const THUMB0 = P(150, 128), THUMB_OPEN = P(182, 96);
function finger(p, key) {
  const [, x, len, spread] = FING.find((f) => f[0] === key), k = p[key] || 0, cv = CURL[p.curl || "fist"];
  const seglen = [len * 0.45, len * 0.32, len * 0.23];
  let a = 0, at = P(x, 86); const pts = [at];
  seglen.forEach((l, n) => { a += cv[n] * k; const proj = Math.cos(a * D); at = add(at, P(Math.sin(spread * D) * proj, -proj), l); pts.push(at); });
  return pts;
}
function thumbTarget(p) {
  const tip = (k) => finger(p, k)[3];
  const t = p.tt;
  if (!t) return null;
  if (t === "side") { const f = finger(p, "i"); return add(f[2], P(8, 2)); }
  if (t === "fold") return P(116, 106);
  if (t === "tri") { const a = tip("i"), b = tip("m"); return P((a.x + b.x) / 2 + 3, (a.y + b.y) / 2 + 3); }
  return add(tip(t), P(4, 3));
}
function prepFingers(p) {
  const o = Object.assign({ tx: THUMB_OPEN.x, ty: THUMB_OPEN.y }, p), tg = thumbTarget(o);
  if (tg) { const k = o.th ?? 1; o.tx = lerp(THUMB_OPEN.x, tg.x, k); o.ty = lerp(THUMB_OPEN.y, tg.y, k); }
  return o;
}
function fingers(p) {
  let s = rect(88, 150, 52, 24, 8, C.shirt) + `<path d="M84 92 Q82 140 96 152 H132 Q148 142 150 120 L146 92 Z" fill="${C.skin}"/>`;
  s += `<path d="M98 138 Q114 132 128 140" stroke="${C.skinD}" stroke-width="1.6" fill="none"/>`;
  const fs = FING.map(([key]) => [key, finger(p, key)]);
  // fingers bent past flat are seen from their back: darker
  for (const [, pts] of fs) for (let n = 0; n < 3; n++) { const back = pts[n + 1].y > pts[n].y + 0.5; s += seg(pts[n], pts[n + 1], 11.5 - n * 1.2, back ? C.skinD : C.skin); }
  for (const [, pts] of fs) s += circ(pts[3], 4.6, pts[3].y > pts[2].y ? C.skinD : C.skin);
  if (p.ball) { const c = P(118, 112), sq = p.ball; s += `<ellipse cx="${c.x}" cy="${c.y}" rx="${f1(16 + 8 * sq)}" ry="${f1(14 - 6 * sq)}" fill="#7ec8e3" opacity=".95"/>`; }
  const T = P(p.tx, p.ty), dx = T.x - THUMB0.x, dy = T.y - THUMB0.y, M = add(P((THUMB0.x + T.x) / 2, (THUMB0.y + T.y) / 2), P(-dy, dx), -0.18);
  s += `<path d="M${THUMB0.x - 8} ${THUMB0.y + 8} Q${f1(M.x)} ${f1(M.y)} ${f1(T.x)} ${f1(T.y)}" stroke="${C.skin}" stroke-width="13" stroke-linecap="round" fill="none"/>` + circ(T, 5.2, C.skin);
  if (p.pin != null) { const o = 10 * p.pin, A = finger(p, "i")[3]; s += `<g transform="translate(${f1((A.x + T.x) / 2)} ${f1((A.y + T.y) / 2 - 2)})"><path d="M0 0 L22 ${f1(-6 - o)} M0 0 L22 ${f1(6 + o)}" stroke="${C.wood}" stroke-width="6" stroke-linecap="round"/>${circ(P(2, 0), 3.5, "#9aa3ad")}</g>`; }
  if (p.coin != null) { const A = finger(p, "i")[3]; s += circ(P((A.x + T.x) / 2, (A.y + T.y) / 2), 6, "#e6b84a", 'stroke="#b88a2a" stroke-width="1.5"'); }
  const idx = fs[0][1];
  return { svg: s, pts: { thumb: T, itip: idx[3], mcp: P(116, 92), c: P(116, 110), w: P(114, 150) } };
}
V.fingers = fingers;

// The forearm turn played with the camera: a thumbs-up fist coming toward you (the camera starts from a
// thumbs-up fist), seen from the front; rot turns it (+ = thumb out toward palm up). two: both fists on a
// steering wheel; bare: fingertips toward you, for circles; up: the same fist (holding a jug upright).
function fist(p) {
  const c = P(120, 88), a = p.rot || 0;
  let s = circ(P(120, 98), 25, C.shirt, 'opacity=".9"');
  const one = (x, y, ang) => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)})">` +
    `<rect x="-13" y="-30" width="13" height="27" rx="6.5" fill="${C.skin}" stroke="${C.skinD}" stroke-width="1.2"/>` +
    rect(-21, -10, 42, 40, 11, C.skin) + [0, 1, 2].map((n) => `<path d="M-18 ${f1(0 + n * 9.5)} h36" stroke="${C.skinD}" stroke-width="1.6"/>`).join("") + `</g>`;
  if (p.two) {
    s = `<g transform="rotate(${f1(a)} ${c.x} ${c.y})"><circle cx="${c.x}" cy="${c.y}" r="52" fill="none" stroke="#4a4f5c" stroke-width="9"/>${seg(P(c.x - 50, c.y), P(c.x + 50, c.y), 6, "#4a4f5c")}${one(c.x - 52, c.y + 4, -90 + 90)}${one(c.x + 52, c.y + 4, 0)}</g>`;
    return { svg: s, pts: { c: Object.assign(P(c.x, c.y), { r: 18 }) } };
  }
  if (p.bare) {
    s += `<g transform="rotate(${f1(a)} ${c.x} ${c.y})">${rect(c.x - 27, c.y - 14, 54, 26, 12, C.skin)}${[-19, -6.5, 6, 18].map((x, i) => circ(P(c.x + x, c.y + 1), i > 0 && i < 3 ? 7 : 6.2, C.skinD)).join("")}${seg(P(c.x - 24, c.y + 8), P(c.x - 30, c.y + 18), 9, C.skin)}</g>`;
    return { svg: s, pts: { c: Object.assign(P(120, 98), { r: 30 }) } };
  }
  s += `<g transform="rotate(${f1(a)} ${c.x} ${c.y + 10})">${one(c.x, c.y, 0)}</g>`;
  return { svg: s, pts: { c: Object.assign(P(120, 98), { r: 31 }) } };
}
V.fist = fist;

// A 2-link reach: the middle joint E between base and target T (lengths l1, l2), bent to the side `bend` (+1 or -1).
// A target out of reach is pulled in along the line, so the limb is straight toward it.
function ik2(base, l1, l2, T, bend = 1) {
  const dx = T.x - base.x, dy = T.y - base.y, d0 = Math.hypot(dx, dy) || 1e-6, d = Math.min(d0, l1 + l2 - 0.01), ux = dx / d0, uy = dy / d0;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const M = P(base.x + ux * a, base.y + uy * a);
  return { E: P(M.x - uy * h * bend, M.y + ux * h * bend), T: P(base.x + ux * d, base.y + uy * d) };
}
// Skin with a thin darker edge, so fingers read apart from each other.
const limb = (a, b, w, col = C.skin, edge = "#d79f78") => seg(a, b, w + 2.6, edge) + seg(a, b, w, col);

// The hand from the thumb side (a right hand: fingers up, palm to the left, back of the hand to the right), so a
// pinch shows as a round O and a fist or a hook shows its shape. The other three fingers stand just behind the index.
// i m r l: how far each finger bends (0 straight, 1 all the way); curl: "fist" (all three knuckles), "hook" (big knuckle
// straight), "pinch" (a soft bend), "key" (curled, for the key pinch); curlI: the index finger's own curl;
// tt + th: where the thumb tip goes ("i" index tip, "tri" index and middle tips, "side" the side of the index finger,
// "fold" over the curled fingers, "open" spread away) and how far (0..1), worked out into tx ty before blending;
// ball: putty in the palm (0 round, 1 squeezed); pin: a clothespin between thumb and index (1 shut, 0 squeezed open);
// coin, key: held at the pinch.
const HS = { mcp: P(128, 94), cmc: P(114, 134) };
const HFING = [["i", 48, 0], ["m", 52, 3.5], ["r", 49, 7], ["l", 40, 10.5]];
const HCURL = { fist: [86, 100, 72], hook: [0, 102, 82], pinch: [42, 52, 26], key: [74, 96, 60] };
const THUMB_REST = P(86, 98), THUMB_WIDE = P(80, 108);
function hchain(p, key) {
  const [, len, off] = HFING.find((f) => f[0] === key), k = p[key] || 0, cv = HCURL[(key === "i" && p.curlI) || p.curl || "fist"];
  let a = 0, at = P(HS.mcp.x + off, HS.mcp.y - off * 0.5); const pts = [at];
  [0.45, 0.32, 0.23].forEach((f, n) => { a += cv[n] * k; at = add(at, P(-Math.sin(a * D), -Math.cos(a * D)), len * f); pts.push(at); });
  return pts;
}
function hTarget(p) {
  const I = hchain(p, "i"), M = hchain(p, "m");
  switch (p.tt) {
    case "i": return add(I[3], P(-3, 4));
    case "tri": return P((I[3].x + M[3].x) / 2 - 3, (I[3].y + M[3].y) / 2 + 4);
    case "side": return add(P((I[1].x + I[2].x) / 2, (I[1].y + I[2].y) / 2), P(-3, 6));
    case "fold": return add(I[2], P(-7, 4));
    case "open": return THUMB_WIDE;
    default: return null;
  }
}
function hprep(p) {
  const o = Object.assign({ tx: THUMB_REST.x, ty: THUMB_REST.y }, p), tg = hTarget(o);
  if (tg) { const k = o.th ?? 1; o.tx = lerp(THUMB_REST.x, tg.x, k); o.ty = lerp(THUMB_REST.y, tg.y, k); }
  return o;
}
function hside(p) {
  let s = seg(P(130, 182), P(130, 152), 28, C.shirt);
  // the three fingers behind the index, darker
  for (const key of ["l", "r", "m"]) { const f = hchain(p, key); for (let n = 0; n < 3; n++) s += limb(f[n], f[n + 1], 10.5 - n, C.skinD, "#c98d66"); s += circ(f[3], 4.4, C.skinD); }
  // the palm and the back of the hand
  s += `<path d="M114 156 Q108 128 112 100 Q120 86 138 90 Q146 120 144 156 Z" fill="${C.skin}" stroke="#d79f78" stroke-width="1.4"/>`;
  if (p.ball) { const sq = p.ball; s += `<ellipse cx="${f1(106 + 2 * sq)}" cy="${f1(110)}" rx="${f1(14 - 5 * sq)}" ry="${f1(13 + 4 * sq)}" fill="#7ec8e3"/>`; }
  const I = hchain(p, "i");
  for (let n = 0; n < 3; n++) s += limb(I[n], I[n + 1], 11.5 - n);
  s += circ(I[3], 5, C.skin);
  const T0 = P(p.tx, p.ty), th = ik2(HS.cmc, 30, 26, T0, -1), T = th.T;
  s += limb(HS.cmc, th.E, 15) + limb(th.E, T, 12.5) + circ(T, 6, C.skin) + `<ellipse cx="${f1(T.x - 1)}" cy="${f1(T.y - 1)}" rx="3" ry="2.2" fill="#f7d9c4"/>`;
  if (p.pin != null) { const m = P((I[3].x + T.x) / 2, (I[3].y + T.y) / 2), o = 4 + 9 * p.pin; s += `<g transform="translate(${f1(m.x)} ${f1(m.y)})"><path d="M2 0 L-26 ${f1(-o)} M2 0 L-26 ${f1(o)}" stroke="${C.wood}" stroke-width="6" stroke-linecap="round"/>${circ(P(-2, 0), 3.4, "#9aa3ad")}</g>`; }
  if (p.coin != null) { const m = P((I[3].x + T.x) / 2, (I[3].y + T.y) / 2 - 1); s += `<ellipse cx="${f1(m.x)}" cy="${f1(m.y)}" rx="7.5" ry="2.6" fill="#e6b84a" stroke="#b88a2a" stroke-width="1.2"/>`; }
  if (p.key) { const m = add(P((I[1].x + I[2].x) / 2, (I[1].y + I[2].y) / 2), P(-10, 2)); s += `<g transform="translate(${f1(m.x)} ${f1(m.y)})">${circ(P(0, 0), 7, "#c9a227")}${circ(P(0, 0), 2.6, "#fff")}${rect(-34, -2, 28, 4, 1.5, "#c9a227")}${rect(-30, 2, 4, 4, 1, "#c9a227")}${rect(-24, 2, 3, 3, 1, "#c9a227")}</g>`; }
  // drawn a third bigger than it was laid out, around the middle of the picture
  const k = 1.3, o = P(124, 112), big = (q) => Object.assign(P(o.x + (q.x - o.x) * k, o.y + (q.y - o.y) * k), q.r ? { r: q.r * k } : {});
  const pts = { thumb: big(Object.assign(P(T.x, T.y), { r: 10 })), itip: big(I[3]), mcp: big(Object.assign(P(HS.mcp.x, HS.mcp.y), { r: 11 })), w: big(P(130, 152)) };
  return { svg: `<g transform="translate(${f1(o.x * (1 - k))} ${f1(o.y * (1 - k))}) scale(${k})">${s}</g>`, pts };
}
V.hside = hside;

// Key Pinch on Medium and Hard: keep pinching and turn, like a key in a lock (the camera reads the hand's turn).
// Seen from the front: the key's head between thumb and index turns in the lock.
function keyTurn(u) {
  const k = u < 0.2 ? 0 : u < 0.5 ? ease((u - 0.2) / 0.3) : u < 0.7 ? 1 : u < 0.92 ? 1 - ease((u - 0.7) / 0.22) : 0, ang = 70 * k;
  let s = circ(P(120, 104), 50, "#cfd8dc") + circ(P(120, 104), 50, "none", 'stroke="#aab7bd" stroke-width="3"') + `<path d="M120 96 a7 7 0 1 1 0.01 0 M116 102 h8 l3 22 h-14 z" fill="#4a4f5c"/>`;
  s += `<g transform="rotate(${f1(ang)} 120 104)">${rect(117, 70, 6, 34, 2, "#c9a227")}${rect(102, 40, 36, 32, 12, "#e0b93a")}${circ(P(120, 52), 5, "#cfd8dc")}` +
    // the thumb pad on one face of the key, the curled index finger on the other
    `${limb(P(80, 96), P(94, 58), 13)}${circ(P(95, 56), 7, C.skin)}${limb(P(166, 100), P(152, 74), 15)}${limb(P(152, 74), P(142, 56), 12)}${circ(P(142, 55), 6.5, C.skin)}</g>`;
  s += `<g opacity="${k > 0 && k < 1 ? 1 : 0.4}">${turn(P(120, 104), 64, -120, -40)}</g>`;
  return { svg: s, stage: k > 0.5 ? 1 : 0 };
}

// The hand exercises from the thumb side (Thumb Touches from the palm, where the thumb can be seen crossing over).
// kf: keyframes (the first is the start), props over the hand.
const HANDX = {
  grip: { p: "hand", say: "Open your hand wide. Then close it into a tight fist and hold. Open again.", j: "mcp", kf: [{ tt: "open" }, { i: 1, m: 1, r: 1, l: 1, tt: "fold" }], t: ["Open wide", "Make a fist"] },
  tippinch: { p: "hand", say: "Touch your thumb tip to your index fingertip, like a round O. Hold, then open.", j: "thumb", kf: [{ curl: "pinch", tt: "open" }, { curl: "pinch", i: 1, m: 0.3, r: 0.3, l: 0.3, tt: "i" }], t: ["Spread them apart", "Pinch the tips: an O"] },
  keypinch: { p: "hand", say: "Curl your index finger. Press your thumb pad on its side, like holding a key. On Medium and Hard, turn it like a key too.", j: "thumb",
    kf: [{ curlI: "key", i: 1, m: 1, r: 1, l: 1, tt: "open", key: 1 }, { curlI: "key", i: 1, m: 1, r: 1, l: 1, tt: "side", key: 1 }], t: ["Curl your fingers", "Thumb on the side"],
    then: { f: keyTurn, dur: 4, st: ["Medium and Hard: keep pinching", "Turn it like a key"] } },
  tripod: { p: "hand", say: "Open your thumb, index and middle finger. Close them so all three tips touch.", j: "thumb", kf: [{ curl: "pinch", tt: "open" }, { curl: "pinch", i: 1, m: 1, r: 0.3, l: 0.3, tt: "tri" }], t: ["Open wide", "Three tips touch"] },
  curls: { p: "hand", say: "Keep your big knuckles straight. Bend your fingers into a hook, then straighten them.", j: "mcp", kf: [{ curl: "hook" }, { curl: "hook", i: 1, m: 1, r: 1, l: 1 }], t: ["Fingers straight", "Bend into a hook"] },
  putty: { p: "hand", say: "Hold the putty in your palm. Squeeze it as hard as is OK, then relax.", j: "mcp", kf: [{ ball: 0, i: 0.45, m: 0.45, r: 0.45, l: 0.45, tt: "fold", th: 0.4 }, { ball: 1, i: 0.85, m: 0.85, r: 0.85, l: 0.85, tt: "fold", th: 0.85 }], t: ["Putty in your palm", "Squeeze"] },
  clothespin: { p: "hand", say: "Hold the clothespin between your thumb and finger. Squeeze it open, then clip it on.", j: "thumb", kf: [{ curl: "pinch", i: 0.55, tt: "i", th: 0.7, pin: 1 }, { curl: "pinch", i: 0.95, tt: "i", th: 0.97, pin: 0 }], t: ["Hold the pin", "Squeeze it"] },
  coins: { p: "hand", say: "Pinch one coin with your thumb and finger, move it over the cup and let it drop.", j: "thumb", kf: [{ curl: "pinch", coin: 1, i: 1, tt: "i" }, { curl: "pinch", coin: 1, i: 1, tt: "i", _dx: -44, _dy: -14 }], t: ["Pinch a coin", "Move it over the cup"],
    props: () => `<path d="M22 128 h44 l-6 36 h-32 z" fill="#c8d6e5"/>` },
  thumbs: { p: "thumb", v: "fingers", say: "Touch your thumb to each fingertip in turn: pointer, middle, ring, little finger.", j: "thumb",
    kf: [{ curl: "pinch" }, { curl: "pinch", i: 1, tt: "i" }, { curl: "pinch", m: 1, tt: "m" }, { curl: "pinch", r: 1, tt: "r" }, { curl: "pinch", l: 1.1, tt: "l" }], t: ["Fingers open", "Thumb to each finger"] },
};
for (const [id, h] of Object.entries(HANDX)) DEMO[id] = Object.assign({ v: "hside" }, h);

// ---------------------------------------------------------------- the screen and a tapping finger
const scr = (inner) => rect(30, 6, 180, 128, 14, FRAME) + rect(37, 13, 166, 114, 8, SCREEN) + inner;
// A pointing hand whose fingertip is at (x, y); press: 0..1 pushes it in a little.
function hand(x, y, press = 0) {
  const s = 1 - press * 0.08;
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s)})">` +
    `<path d="M-5 2 L-5 26 Q-14 26 -16 34 Q-18 52 -2 60 L20 60 Q30 50 28 34 L28 28 Q24 24 20 26 L20 24 Q16 20 12 22 L12 22 Q8 18 4 20 L4 2 Q-0.5 -5 -5 2 Z" fill="${C.skin}" stroke="${C.skinD}" stroke-width="1.5"/>` +
    rect(-12, 58, 34, 20, 4, C.shirt) + `</g>`;
}
const ripple = (x, y, k) => (k > 0 && k < 1 ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(6 + 16 * k)}" fill="none" stroke="${RING}" stroke-width="${f1(4 * (1 - k))}" opacity="${f1(1 - k)}"/>` : "");
// Where the finger waits between taps: just below the screen, pointing up, so it reads as a hand at the ready.
const REST = P(184, 142);
// Taps at targets one after another over u in 0..1: where the finger is, which target is next or just hit, and
// how far into the tap. Each step: move there (55%), tap (25%), wait (20%).
function taps(targets, u, from = REST) {
  const n = targets.length, x = Math.min(u * n, n - 1e-6), i = Math.floor(x), f = x - i;
  const prev = i ? targets[i - 1] : from, t = targets[i];
  if (f < 0.55) { const k = ease(f / 0.55); return { at: P(lerp(prev.x, t.x, k), lerp(prev.y, t.y, k)), i, press: 0, tap: -1, done: i }; }
  const k = (f - 0.55) / 0.25;
  return { at: t, i, press: f < 0.8 ? Math.sin(Math.min(1, k) * Math.PI) : 0, tap: Math.min(1, k), done: i + (f >= 0.68 ? 1 : 0) };
}
// The whole loop for a screen game: lead-in (finger comes up), the taps, then a short rest with all done.
function tapLoop(targets, u) {
  if (u < 0.1) { const k = ease(u / 0.1); return { at: P(lerp(REST.x, targets[0].x, k * 0.4), lerp(REST.y + 8, REST.y, k)), i: 0, press: 0, tap: -1, done: 0 }; }
  if (u > 0.88) return { at: P(lerp(targets[targets.length - 1].x, REST.x, ease((u - 0.88) / 0.12)), lerp(targets[targets.length - 1].y, REST.y, ease((u - 0.88) / 0.12))), i: targets.length, press: 0, tap: -1, done: targets.length };
  return taps(targets, (u - 0.1) / 0.78);
}
const btn = (x, y, w, h, label, state, size = 13) => rect(x, y, w, h, 8, state === "go" ? GO : state === "on" ? "#ffd35a" : "#dfe7ea", state === "go" ? "" : `stroke="#c3cfd4"`) + text(x + w / 2, y + h / 2 + 0.5, label, size, state === "go" ? "#fff" : INK);
const tick = (x, y) => `<path d="M${x - 6} ${y} l4 5 l9 -10" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const star = (x, y, r, fill = "#f2b632") => { let d = ""; for (let n = 0; n < 10; n++) { const a = -Math.PI / 2 + n * Math.PI / 5, rr = n % 2 ? r * 0.45 : r; d += `${n ? "L" : "M"}${f1(x + Math.cos(a) * rr)} ${f1(y + Math.sin(a) * rr)}`; } return `<path d="${d}Z" fill="${fill}"/>`; };
const apple = (x, y, r = 14) => circ(P(x, y), r, "#e2463b") + `<path d="M${x} ${y - r} q2 -7 7 -8" stroke="#6b4a32" stroke-width="2.5" fill="none"/><ellipse cx="${x + 6}" cy="${y - r - 4}" rx="5" ry="2.6" fill="#4caf50"/>`;

// One function per screen game: (u) => { svg, stage, hand } where hand is the tapping finger.
function choice(prompt, labels, right, stage2) {
  return (u) => {
    const xs = labels.map((_, n) => 120 + (n - (labels.length - 1) / 2) * (150 / labels.length)), w = 150 / labels.length - 8;
    const T = taps([P(xs[right], 108)], Math.min(1, Math.max(0, (u - 0.3) / 0.5)));
    const done = u > 0.3 && T.done > 0;
    let s = prompt(u);
    labels.forEach((l, n) => { s += btn(xs[n] - w / 2, 94, w, 28, l, n === right && done ? "go" : "", l.length > 7 ? 11 : 13); if (n === right && done) s += tick(xs[n] + w / 2 - 12, 102); });
    return { svg: scr(s), stage: u < 0.3 ? 0 : 1, hand: u < 0.3 ? null : T, rip: T };
  };
}
const think = (u) => u < 0.3;
const SCREENS = {
  tap: (u) => { const lanes = [0, 1, 2, 3], lit = [2, 0, 3, 1], x = (n) => 58 + n * 41, T = tapLoop(lit.map((n) => P(x(n), 86)), u); let s = "";
    lanes.forEach((n) => { const on = lit[Math.min(T.i, 3)] === n && T.i < 4; s += rect(x(n) - 18, 18, 36, 104, 6, on ? "#ffd35a" : "#e3eaee"); });
    return { svg: scr(s), hand: T }; },
  rhythm: (u) => { const lanes = [0, 1, 2, 3], seq = [1, 3, 0, 2], x = (n) => 58 + n * 41, T = tapLoop(seq.map((n) => P(x(n), 106)), u); let s = "";
    lanes.forEach((n) => { s += rect(x(n) - 18, 18, 36, 104, 6, "#e3eaee"); }); s += `<line x1="40" y1="106" x2="200" y2="106" stroke="${GO}" stroke-width="4"/>`;
    if (T.i < 4) { const sub = (u - 0.1) / 0.78 * 4 - T.i, ny = T.tap >= 0 ? 106 : lerp(26, 106, Math.min(1, Math.max(0, sub) / 0.55)); s += circ(P(x(seq[T.i]), ny), 11, "#4b7bec"); }
    return { svg: scr(s), hand: T }; },
  scales: (u) => { const order = [0, 1, 2, 3], x = (n) => 58 + n * 41, T = tapLoop(order.map((n) => P(x(n), 100)), u); let s = text(120, 28, "1  2  3  4", 16);
    order.forEach((n) => { s += rect(x(n) - 18, 44, 36, 78, 6, T.done > n && T.i < 5 ? "#bfe3cf" : "#fff", 'stroke="#c3cfd4"') + text(x(n), 62, String(n + 1), 15, "#7a8790"); });
    return { svg: scr(s), hand: T }; },
  drum: (u) => { const seq = [0, 1, 0, 1, 0, 1], x = (n) => 88 + n * 64, T = tapLoop(seq.map((n) => P(x(n), 86)), u); let s = "";
    [0, 1].forEach((n) => { s += rect(x(n) - 28, 22, 56, 98, 8, seq[Math.min(T.i, 5)] === n && T.press > 0 ? "#ffd35a" : "#e3eaee"); });
    return { svg: scr(s), hand: T }; },
  beat: (u) => { const T = tapLoop([P(120, 82), P(120, 82), P(120, 82), P(120, 82)], u), pulse = T.press; const note = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="6" ry="4.5" fill="#4b7bec" transform="rotate(-20 ${x} ${y})"/><path d="M${x + 5} ${y - 1} v-20 q6 4 9 10" stroke="#4b7bec" stroke-width="2.6" fill="none"/>`; let s = note(66, 40) + note(166, 36);
    s += circ(P(120, 82), 30 + pulse * 5, pulse > 0 ? "#ffd35a" : "#dfe7ea", 'stroke="#c3cfd4"') + text(120, 82, "TAP", 14); return { svg: scr(s), hand: T }; },
  mole: (u) => { const holes = [P(70, 58), P(120, 58), P(170, 58), P(70, 104), P(120, 104), P(170, 104)], seq = [4, 0, 5], T = tapLoop(seq.map((n) => add(holes[n], P(0, -4))), u); let s = "";
    holes.forEach((h, n) => { s += `<ellipse cx="${h.x}" cy="${h.y + 8}" rx="20" ry="7" fill="#7a5a3c"/>`; if (seq[T.i] === n && T.done === T.i) s += circ(add(h, P(0, -2)), 12, "#a0785a") + circ(add(h, P(-4, -5)), 2, INK) + circ(add(h, P(4, -5)), 2, INK); });
    return { svg: scr(s), hand: T }; },
  dial: (u) => keypad("4 2 7", u),
  span: (u) => { if (u < 0.32) { const n = Math.min(2, Math.floor(u / 0.32 * 3)); return { svg: scr(text(120, 70, "3 8 5".split(" ")[n], 44, "#4b7bec")), stage: 0 }; } const r = keypad("3 8 5", (u - 0.32) / 0.68); r.stage = 1; return r; },
  numhunt: (u) => { const keys = ["7", "2", "9", "4", "1", "6", "3", "8", "5"], order = ["1", "2", "3"], pos = (n) => P(78 + (n % 3) * 42, 34 + Math.floor(n / 3) * 34), T = tapLoop(order.map((k) => pos(keys.indexOf(k))), u); let s = "";
    keys.forEach((k, n) => { const hit = order.indexOf(k) > -1 && order.indexOf(k) < T.done; s += btn(pos(n).x - 17, pos(n).y - 13, 34, 26, k, hit ? "go" : "", 15); }); return { svg: scr(s), hand: T }; },
  typeword: (u) => letters("CAT", "TCAOEB", u),
  spell: (u) => { const r = letters("SUN", "NUSAEB", u, (s) => s + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => seg(P(120 + Math.cos(a * D) * 15, 32 + Math.sin(a * D) * 15), P(120 + Math.cos(a * D) * 21, 32 + Math.sin(a * D) * 21), 3, "#f2b632")).join("") + circ(P(120, 32), 11, "#f2b632")); return r; },
  change: (u) => { const coins = [["$1", 66], ["50¢", 120], ["25¢", 174]], seq = [0, 1], T = tapLoop(seq.map((n) => P(coins[n][1], 100)), u), paid = ["$0.00", "$1.00", "$1.50"][Math.min(T.done, 2)];
    let s = text(120, 30, "Price $1.50", 15) + text(120, 56, "Paid " + paid, 15, T.done >= 2 ? GO : "#7a8790"); coins.forEach(([l, x]) => { s += circ(P(x, 100), 18, "#e6b84a", 'stroke="#b88a2a" stroke-width="2"') + text(x, 100, l, 12); }); return { svg: scr(s), hand: T }; },
  tapcount: (u) => { const T = tapLoop([P(120, 96), P(120, 96), P(120, 96)], u); let s = text(120, 34, "Tap 3 times", 16) + text(120, 58, "● ".repeat(Math.min(3, T.done)).trim() || " ", 16, GO);
    s += circ(P(120, 98), 22, T.press > 0 ? "#ffd35a" : "#dfe7ea", 'stroke="#c3cfd4"'); return { svg: scr(s), hand: T }; },
  pinch: (u) => drag(P(70, 58), P(164, 96), (x, y) => circ(P(x, y), 7, "#4b7bec"), (s) => s + rect(144, 76, 40, 40, 6, "#bfe3cf", `stroke="${GO}" stroke-width="2"`), u),
  pegboard: (u) => drag(P(66, 96), P(150, 56), (x, y) => rect(x - 5, y - 9, 10, 18, 3, "#e2463b"), (s) => { [[110, 56], [150, 56], [190, 56], [110, 96], [150, 96]].forEach(([x, y]) => { s += circ(P(x, y), 8, "#7a8790"); }); return s; }, u),
  tower: (u) => { const T = tapLoop([P(70, 90), P(170, 90)], u), held = T.done === 1; let s = "";
    [70, 120, 170].forEach((x) => { s += rect(x - 3, 54, 6, 64, 3, C.woodD); }); s += rect(44, 116, 152, 6, 3, C.wood);
    const ring = (x, y, w, col) => rect(x - w / 2, y, w, 10, 5, col);
    s += ring(70, 104, 44, "#4b7bec") + ring(70, 94, 34, "#2fa36b"); const top = T.done >= 2 ? P(170, 104) : held ? P(70, 40) : P(70, 84); s += ring(top.x, top.y, 24, "#ef7d22");
    return { svg: scr(s), hand: T }; },
  cancel: (u) => scan(u, false), lookleft: (u) => scan(u, true),
  bisect: (u) => { const T = tapLoop([P(126, 72)], u); let s = `<line x1="58" y1="72" x2="194" y2="72" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
    if (T.done) s += `<line x1="126" y1="60" x2="126" y2="84" stroke="${GO}" stroke-width="4"/>`; return { svg: scr(s), hand: T }; },
  quick: (u) => { const show = u > 0.42, T = show ? taps([P(120, 70)], Math.min(1, (u - 0.42) / 0.4)) : { at: REST, press: 0, tap: -1, done: 0 }; let s = show && !T.done ? circ(P(120, 70), 24, "#4b7bec") : show ? circ(P(120, 70), 24, GO) + tick(122, 70) : text(120, 70, "Wait…", 15, "#7a8790");
    return { svg: scr(s), hand: T, stage: show ? 1 : 0 }; },
  gonogo: (u) => { const seg3 = Math.floor(u * 3), f = u * 3 - seg3, kind = ["go", "no", "go"][seg3], T = kind === "go" ? taps([P(120, 80)], Math.min(1, f / 0.8)) : { at: REST, press: 0, tap: -1, done: 0 };
    let s = circ(P(120, 80), 26, kind === "go" ? GO : "#f0a640") + text(120, 32, kind === "go" ? "Green: tap" : "Orange: wait", 14, kind === "go" ? GO : "#b06b10"); return { svg: scr(s), hand: T }; },
  watch: (u) => { const seg3 = Math.floor(u * 3), f = u * 3 - seg3, kind = ["sq", "star", "tri"][seg3], T = kind === "star" ? taps([P(120, 66)], Math.min(1, f / 0.8)) : { at: REST, press: 0, tap: -1, done: 0 };
    let s = rect(37, 13, 166, 114, 8, "#1e2a45") + (kind === "star" ? star(120, 66, 22) : kind === "sq" ? rect(102, 48, 36, 36, 4, "#8aa0c8") : `<path d="M120 44 L142 86 H98 Z" fill="#8aa0c8"/>`); return { svg: scr(s), hand: T }; },
  twoatonce: (u) => { const seg3 = Math.floor(u * 3), f = u * 3 - seg3, ev = [["L", "4"], ["R", ""], ["N", "3"]][seg3], T = ev[0] === "N" ? { at: REST, press: 0, tap: -1, done: 0 } : taps([P(ev[0] === "L" ? 78 : 162, 70)], Math.min(1, f / 0.8));
    let s = `<line x1="120" y1="18" x2="120" y2="122" stroke="#c3cfd4" stroke-width="2"/>` + text(78, 70, ev[1] || "", 34, "#4b7bec") + circ(P(162, 64), 16, ev[0] === "R" ? "#ffd35a" : "#cfd8dc") + rect(156, 80, 12, 10, 2, "#7a8790"); return { svg: scr(s), hand: T }; },
  trail: (u) => { const pts = [P(66, 36), P(160, 50), P(90, 100), P(176, 108)], T = tapLoop(pts, u); let s = "";
    for (let n = 1; n < Math.min(T.done, 4); n++) s += seg(pts[n - 1], pts[n], 3, GO); if (T.done && T.done < 4 && T.press === 0 && T.tap < 0) s += seg(pts[T.done - 1], T.at, 3, GO);
    pts.forEach((p, n) => { s += circ(p, 13, n < T.done ? GO : "#fff", 'stroke="#4b7bec" stroke-width="2"') + text(p.x, p.y, String(n + 1), 13, n < T.done ? "#fff" : INK); }); return { svg: scr(s), hand: T }; },
  pairs: (u) => { const cards = [P(70, 46), P(120, 46), P(170, 46), P(70, 98), P(120, 98), P(170, 98)], T = tapLoop([cards[1], cards[5]], u); let s = "";
    cards.forEach((c, n) => { const up = (n === 1 && T.done >= 1) || (n === 5 && T.done >= 2); s += rect(c.x - 20, c.y - 22, 40, 44, 6, up ? "#fff" : "#4b7bec", 'stroke="#c3cfd4"') + (up ? star(c.x, c.y, 12) : ""); }); return { svg: scr(s), hand: T }; },
  nback: choice((u) => text(120, 54, u < 0.15 ? "K" : "K", 44, "#4b7bec") + text(120, 22, "Last letter: K", 12, "#7a8790"), ["Same", "Different"], 0),
  wordlist: (u) => { if (u < 0.32) return { svg: scr(text(120, 44, "Bread", 18) + text(120, 70, "River", 18) + text(120, 96, "Chair", 18)), stage: 0 };
    const r = choice(() => text(120, 44, "Which did you see?", 14, "#7a8790"), ["Lamp", "River", "Coat"], 1)((u - 0.32) / 0.68 * 0.7 + 0.3); r.stage = 1; return r; },
  shopping: (u) => { if (u < 0.32) return { svg: scr(text(120, 30, "Shopping list", 13, "#7a8790") + apple(84, 76) + text(150, 76, "Milk", 18)), stage: 0 };
    const r = choice(() => text(120, 44, "Fill your basket", 14, "#7a8790"), ["Soap", "Milk", "Rice"], 1)((u - 0.32) / 0.68 * 0.7 + 0.3); r.stage = 1; return r; },
  faces: (u) => { const face = (x) => circ(P(x, 50), 22, C.skin) + `<path d="M${x - 22} 46 A22 22 0 0 1 ${x + 22} 46" stroke="${C.hair}" stroke-width="8" fill="none"/>` + circ(P(x - 7, 52), 2, INK) + circ(P(x + 7, 52), 2, INK);
    if (u < 0.32) return { svg: scr(face(120) + text(120, 96, "This is Ana", 16)), stage: 0 };
    const r = choice(() => face(120), ["Ben", "Ana", "Joy"], 1)((u - 0.32) / 0.68 * 0.7 + 0.3); r.stage = 1; return r; },
  next: choice(() => circ(P(64, 50), 12, "#4b7bec") + `<path d="M100 62 L112 38 L124 62 Z" fill="#ef7d22"/>` + circ(P(148, 50), 12, "#4b7bec") + text(184, 50, "?", 26, "#7a8790"), ["▲", "●", "■"], 0),
  rotate: choice(() => `<path d="M70 30 h14 v30 h14 v12 h-28 z" fill="#4b7bec"/><path d="M150 36 h30 v14 h-12 v14 h-18 z" fill="#4b7bec"/>`, ["Same shape", "Mirror image"], 0),
  clock: choice(() => circ(P(120, 52), 32, "#fff", 'stroke="#25303b" stroke-width="3"') + seg(P(120, 52), P(120, 28), 3, INK) + seg(P(120, 52), P(138, 52), 4, INK), ["3:00", "12:15", "6:00"], 0),
  ruleswitch: choice(() => text(120, 24, "Match the bottom card", 12, "#7a8790") + rect(104, 40, 32, 40, 5, "#fff", 'stroke="#c3cfd4"') + circ(P(120, 60), 9, "#e2463b"), ["● red", "■ blue", "▲ green"], 0),
  errands: (u) => { const jobs = [["Bank 9–12", 44], ["Shop 9–5", 76], ["Post 2–5", 108]], T = tapLoop(jobs.map(([, y]) => P(150, y)), u); let s = "";
    jobs.forEach(([l, y], n) => { s += btn(70, y - 13, 120, 26, (n < T.done ? n + 1 + ". " : "") + l, n < T.done ? "go" : "", 13); }); return { svg: scr(s), hand: T }; },
  nameit: choice(() => apple(120, 50, 20), ["Apple", "Chair", "Bread"], 0),
  wordpic: choice(() => text(120, 48, "Apple", 24, "#4b7bec"), ["", "", ""], 1),
  wordweb: choice(() => apple(120, 46, 18) + text(120, 76, "What group?", 13, "#7a8790"), ["Fruit", "Tool", "Animal"], 0),
  sentence: choice(() => text(120, 48, "I drink a cup of ___", 15), ["tea", "shoe", "car"], 0),
};
// wordpic's answers are pictures: drawn over its blank buttons
{ const base = SCREENS.wordpic; SCREENS.wordpic = (u) => { const r = base(u); r.svg += apple(120, 108, 9) + rect(57, 101, 20, 14, 3, "#8d6e63") + star(183, 108, 10); return r; }; }
function keypad(digits, u) {
  const seq = digits.split(" "), key = (d) => { const n = d === "0" ? 10 : Number(d) - 1; return P(86 + (n % 3) * 34, 46 + Math.floor(n / 3) * 22); };
  const T = tapLoop(seq.map(key), u); let s = rect(70, 17, 100, 20, 4, "#fff", 'stroke="#c3cfd4"') + text(120, 27, seq.slice(0, T.done).join(" ") || " ", 14);
  for (let n = 0; n < 9; n++) { const p = P(86 + (n % 3) * 34, 46 + Math.floor(n / 3) * 22), d = String(n + 1); s += btn(p.x - 15, p.y - 9, 30, 18, d, seq[T.i] === d && T.press > 0 ? "on" : "", 12); }
  s += btn(105, 103, 30, 18, "0", "", 12);
  return { svg: scr(s), hand: T };
}
function letters(word, keys, u, extra) {
  const pos = (n) => P(60 + n * 24, 100), T = tapLoop(word.split("").map((ch) => pos(keys.indexOf(ch))), u);
  let s = text(120, 34, extra ? "" : word, 22, "#4b7bec") + rect(80, 52, 80, 24, 4, "#fff", 'stroke="#c3cfd4"') + text(120, 64, word.slice(0, T.done) || " ", 16);
  keys.split("").forEach((ch, n) => { s += btn(pos(n).x - 11, 88, 22, 24, ch, "", 13); });
  if (extra) s = extra(s);
  return { svg: scr(s), hand: T };
}
function drag(from, to, thing, board, u) {
  let at, press = 0, phase;
  if (u < 0.2) { at = P(lerp(REST.x, from.x, ease(u / 0.2)), lerp(REST.y, from.y, ease(u / 0.2))); phase = 0; }
  else if (u < 0.3) { at = from; press = 1; phase = 0; }
  else if (u < 0.7) { const k = ease((u - 0.3) / 0.4); at = P(lerp(from.x, to.x, k), lerp(from.y, to.y, k)); press = 1; phase = 1; }
  else if (u < 0.82) { at = to; press = 0; phase = 2; }
  else { const k = ease((u - 0.82) / 0.18); at = P(lerp(to.x, REST.x, k), lerp(to.y, REST.y, k)); phase = 2; }
  const obj = phase === 0 ? from : phase === 1 ? at : to;
  return { svg: scr(board("") + thing(obj.x, obj.y)), hand: { at, press: press * 0.6, tap: -1 }, stage: phase === 2 ? 1 : 0 };
}
function scan(u, left) {
  const items = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) items.push([P(56 + c * 26, 36 + r * 34), (r * 6 + c) % 5 === 1]);
  const stars = items.filter((x) => x[1]).map((x) => x[0]), T = tapLoop(stars, u); let s = left ? rect(39, 15, 8, 110, 4, "#ffd35a") : "";
  items.forEach(([p, isStar], n) => { s += isStar ? star(p.x, p.y, 10) : text(p.x, p.y, "ABCDE"[n % 5], 15, "#7a8790"); });
  stars.slice(0, T.done).forEach((p) => { s += `<circle cx="${p.x}" cy="${p.y}" r="13" fill="none" stroke="${GO}" stroke-width="3"/>`; });
  return { svg: scr(s), hand: T };
}
const SCREEN_SAY = {
  tap: ["Your weaker hand", "Tap the lit lane with one finger, again and again, fast.", "Tap the lit lane"],
  rhythm: ["Your fingers", "Tap each lane when its note reaches the green line.", "Tap on the green line"],
  scales: ["Your fingers", "Tap the lanes in the order of the numbers, one finger at a time.", "Tap 1, 2, 3, 4"],
  drum: ["Two fingers", "Tap one lane, then the other, back and forth, fast.", "Left, right, left, right"],
  beat: ["Your finger", "Tap the button on each beat of the music.", "Tap on the beat"],
  mole: ["Your finger", "Tap the hole where the mole pops up, fast.", "Tap the mole"],
  dial: ["Your weaker hand", "Read the number, then type it on the keys.", "Type the number"],
  span: ["Your eyes, then your finger", "Watch the numbers one at a time. Then type them back in the same order."],
  numhunt: ["Your finger", "Find the numbers and tap them in order: 1, 2, 3 and on.", "Tap 1, 2, 3 in order"],
  typeword: ["Your finger", "Read the word. Tap its letters in order.", "Tap the letters in order"],
  spell: ["Your finger", "Look at the picture. Tap the letters of its name in order.", "Tap the letters in order"],
  change: ["Your finger", "Tap coins until they add up to the price.", "Add up the coins"],
  tapcount: ["Your finger", "Tap the button exactly as many times as it says.", "Tap 3 times"],
  pinch: ["Your finger", "Press on the thing, slide it into the green box and let go."],
  pegboard: ["Your finger", "Press on a peg, slide it over an empty hole and let go."],
  tower: ["Your finger", "Tap a peg to pick up its top ring. Tap another peg to put it there.", "Pick up a ring, put it down"],
  cancel: ["Your eyes and finger", "Start at the top left. Look along each row and tap every star.", "Tap every star"],
  lookleft: ["Your eyes and finger", "Start looking at the glowing bar on the left. Then look right and tap the stars.", "Start on the left"],
  bisect: ["Your finger", "Look at both ends of the line. Tap the exact middle.", "Tap the middle"],
  quick: ["Your finger", "Wait with your finger ready. Tap as soon as the circle shows up."],
  gonogo: ["Your finger", "Tap when the circle is green. Don't tap when it is orange.", "Green: tap. Orange: wait"],
  watch: ["Your finger", "Watch the shapes. Tap only when you see a star.", "Tap only the star"],
  twoatonce: ["Your eyes and finger", "Tap left for an even number. Tap right when the lamp lights up.", "Watch both sides"],
  trail: ["Your finger", "Tap the circles in order, 1, 2, 3, like a dot-to-dot.", "1, 2, 3, 4 in order"],
  pairs: ["Your finger", "Tap two cards to turn them over. Find the two that match.", "Find the matching pair"],
  nback: ["Your finger", "Is this letter the same as the last one? Tap Same or Different.", "Same or different?"],
  wordlist: ["Your eyes, then your finger", "Read the words and remember them. Then tap the ones you saw."],
  shopping: ["Your eyes, then your finger", "Remember the list. Then tap those things on the shelves."],
  faces: ["Your eyes, then your finger", "Learn each face's name. Then tap the right name for the face."],
  errands: ["Your finger", "Tap the jobs in the order you would do them, while each place is open.", "Tap the jobs in order"],
  next: ["Your finger", "Find the pattern. Tap what comes next.", "What comes next?"],
  rotate: ["Your finger", "Picture the left shape turning. Tap Same shape or Mirror image.", "Same shape or mirror?"],
  clock: ["Your finger", "Read the short hand and the long hand. Tap the right time.", "What time is it?"],
  ruleswitch: ["Your finger", "Tap the top card that goes with the bottom card. The rule can change.", "Tap the card that matches"],
  nameit: ["Your voice and finger", "Say the name of the picture out loud. Then tap the right word.", "Say it, then tap the word"],
  wordpic: ["Your finger", "Read the word, say it, and tap its picture.", "Tap the picture"],
  wordweb: ["Your finger", "Look at the picture. Tap the group it belongs to.", "Tap the group"],
  sentence: ["Your finger", "Read the sentence out loud. Tap the word that fits the gap.", "Tap the word that fits"],
};
const SCREEN_STAGES = { span: ["Watch", "Type them back"], wordlist: ["Remember", "Find them"], shopping: ["Remember", "Find them"], faces: ["Learn the name", "Pick the name"], quick: ["Wait", "Tap!"],
  pinch: ["Press and slide", "Let go in the box"], pegboard: ["Press and slide", "Let go over a hole"] };
for (const [id, f] of Object.entries(SCREENS)) { const [p, say, cap] = SCREEN_SAY[id]; DEMO[id] = { p, say, screen: f, dur: id === "gonogo" || id === "watch" || id === "twoatonce" ? 6 : 5.4, st: SCREEN_STAGES[id] || [cap, cap] }; }

// ---------------------------------------------------------------- arm scenes the poses can't show
// Seen from behind, facing the screen: the arm points at the screen and the hand moves across it, so up, down, left,
// right and circles all show. mode "circle": draw a circle in the air; "four": point up, down, left, right in turn
// (quick: a fast reach out and back to the middle each time). Seen from behind, your right is on the picture's right.
function backPoint(u, mode) {
  const c = P(120, 40), SR = P(154, 128);
  let T, stage = 0, path = "", active = -1;
  if (mode === "circle") {
    const k = u < 0.12 ? 0 : u > 0.88 ? 1 : (u - 0.12) / 0.76, a = -Math.PI / 2 + TAU * ease(k);
    T = add(c, P(Math.cos(a) * 46, Math.sin(a) * 24)); stage = k > 0 && k < 1 ? 1 : 0;
    path = `<ellipse cx="${c.x}" cy="${c.y}" rx="46" ry="24" fill="none" stroke="#9fb4b1" stroke-width="3" stroke-dasharray="3 6"/>`;
    // the line drawn so far
    if (k > 0) { const pts = []; for (let n = 0; n <= 40; n++) { const b = -Math.PI / 2 + TAU * ease(k) * n / 40; pts.push(`${f1(c.x + Math.cos(b) * 46)},${f1(c.y + Math.sin(b) * 24)}`); } path += `<polyline points="${pts.join(" ")}" fill="none" stroke="${RING}" stroke-width="3.5" stroke-linecap="round"/>`; }
  } else {
    const spots = [P(120, 14), P(120, 66), P(52, 40), P(188, 40)], n = Math.min(3, Math.floor(u * 4)), f = u * 4 - n;
    const out = mode === "quick" ? (f < 0.15 ? ease(f / 0.15) : f < 0.45 ? 1 : f < 0.65 ? 1 - ease((f - 0.45) / 0.2) : 0) : (f < 0.35 ? ease(f / 0.35) : f < 0.65 ? 1 : f < 0.95 ? 1 - ease((f - 0.65) / 0.3) : 0);
    T = P(lerp(c.x, spots[n].x, out), lerp(c.y, spots[n].y, out)); active = n; stage = out > 0.9 ? 1 : 0;
    spots.forEach((q, i) => { path += rect(q.x - 11, q.y - 8, 22, 16, 3, i === n && out > 0.9 ? "#ffd35a" : "#c9d6dc"); });
    path += `<path d="M114 40 h12 M120 34 v12" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  let s = rect(26, 2, 188, 76, 10, FRAME) + rect(32, 7, 176, 66, 6, SCREEN) + circ(P(120, 4.6), 1.8, LENS) + path;
  const hand = add(P(144, 102), P((T.x - c.x) * 0.42, (T.y - c.y) * 0.5)), arm = ik2(SR, 22, 22, hand, 1);
  s += `<line x1="${f1(hand.x)}" y1="${f1(hand.y)}" x2="${f1(T.x)}" y2="${f1(T.y)}" stroke="${RING}" stroke-width="2" stroke-dasharray="2 5" opacity=".8"/>` + circ(T, 5, RING);
  // the person from behind: chair back, body, head, the other arm resting
  s += rect(80, 142, 80, 30, 8, C.woodD) + `<path d="M86 172 Q84 132 98 124 H142 Q156 132 154 172 Z" fill="${C.shirt}"/>` + seg(P(86, 128), P(78, 162), 11, C.shirtD);
  s += circ(P(120, 108), 16, C.hair) + `<ellipse cx="104" cy="110" rx="3" ry="5" fill="${C.skin}"/><ellipse cx="136" cy="110" rx="3" ry="5" fill="${C.skin}"/>`;
  s += limb(SR, arm.E, 11, C.shirt, C.shirtD) + limb(arm.E, arm.T, 9) + circ(arm.T, 6, C.skin);
  // the words go on top unmirrored, on the side away from the moving arm
  return { svg: s, stage, ring: Object.assign(P(SR.x, SR.y), { r: 12 }), over: (flip) => (flip ? scrLabel(206, 90, "in front of you", "end") : scrLabel(34, 90, "in front of you", "start")) };
}
// Stirring from above: the hand goes round the pot in a circle, the arm following from the shoulder.
function stirTop(u) {
  const pot = P(150, 72), k = u < 0.12 ? 0 : u > 0.9 ? 1 : (u - 0.12) / 0.78, a = -Math.PI / 2 + TAU * 1.5 * ease(k);
  const T = add(pot, P(Math.cos(a) * 20, Math.sin(a) * 16)), SR = P(146, 138), arm = ik2(SR, 34, 32, T, -1);
  let s = rect(10, 14, 220, 106, 12, C.wood, 'opacity=".55"') + L.screenTop() + circ(P(120, 18), 2.6, DEV) + circ(P(120, 18), 1.3, LENS) + circ(pot, 36, "#7a8790") + circ(pot, 30, "#e7a14a") + circ(pot, 30, "none", 'stroke="#5d6770" stroke-width="3"');
  s += `<g opacity="${k > 0 && k < 1 ? 1 : 0.4}">${turn(pot, 44, -100, 220)}</g>`;
  s += `<path d="M70 150 Q72 128 96 124 H146 Q168 128 170 150 Z" fill="${C.shirt}"/>` + circ(P(120, 136), 15, C.hair) + `<polygon points="120,116 126,126 114,126" fill="${C.skin}"/>`;
  s += limb(SR, arm.E, 12, C.shirt, C.shirtD) + limb(arm.E, arm.T, 10) + circ(arm.T, 7.5, C.skin) + circ(arm.T, 3, "#8d6e63");
  return { svg: s, stage: k > 0 && k < 1 ? 1 : 0, ring: Object.assign(P(SR.x, SR.y), { r: 12 }), over: (flip) => (flip ? scrLabel(64, 12, "", "end") : scrLabel(176, 12, "", "start")) };
}
Object.assign(DEMO.trace, { custom: (u) => backPoint(u, "circle"), dur: 5.5, st: ["Point at the screen", "Draw the shape in the air"] });
Object.assign(DEMO.reach, { custom: (u) => backPoint(u, "four"), dur: 7, st: ["Point at the middle", "Point at the lit window"] });
Object.assign(DEMO.quickreach, { custom: (u) => backPoint(u, "quick"), dur: 5.5, st: ["Wait in the middle", "Reach quickly, come back"] });
Object.assign(DEMO.stir, { custom: stirTop, dur: 6, st: ["Hand over the pot", "Stir in big circles"] });
// Cup to Mouth faces the camera (it measures the mouth from the face), so the demo is from the front too: the upper
// arm stays by the side and the elbow bends to bring the cup up to the mouth.
DEMO.cupmouth.pose = { v: "front", a: L.sitF({ ra: 8, re: 4, rf: 0.5, ph: "cup" }), b: L.sitF({ ra: -4, ru: 0.62, re: -154, rf: 1.12, ph: "cup" }),
  t: ["Cup on the table", "Bring it to your mouth"], arrow: (A, B) => arc(add(A.pts.hand, P(10, 0)), add(B.pts.hand, P(14, 4)), -22, false, 0) };

// ---------------------------------------------------------------- the eyes
function eyes(u, pursuit) {
  // the target on the screen, and where the eyes look (they jump for Quick Looks, follow for Follow the Dot)
  let dot, look, green = false, stage = 0;
  if (pursuit) { const a = TAU * u; dot = P(120 + Math.cos(a) * 60, 52 + Math.sin(2 * a) * 24); look = dot; green = u > 0.58 && u < 0.7; stage = green ? 1 : 0; }
  else {
    const spots = [P(64, 26), P(178, 70), P(86, 74)], n = Math.floor(u * 3), f = u * 3 - n;
    dot = f > 0.25 && f < 0.75 ? spots[n] : null; look = f > 0.32 && f < 0.75 ? spots[n] : P(120, 52); stage = dot ? 1 : 0;
  }
  let s = rect(26, 4, 188, 96, 12, FRAME) + rect(33, 11, 174, 82, 7, SCREEN);
  s += `<path d="M114 52 h12 M120 46 v12" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  if (dot) s += circ(dot, 10, green ? GO : "#4b7bec") + (pursuit ? "" : text(dot.x, dot.y, "E", 11, "#fff"));
  // the face, head still
  // the face, head still; the eyes' white is a little bigger than usual so the look is easy to see
  s += circ(P(120, 140), 29, C.skin) + `<path d="M91 136 A29 29 0 0 1 149 136" stroke="${C.hair}" stroke-width="10" fill="none"/>`;
  const eyeAt = (ex) => { const dx = (look.x - 120) / 62, dy = (look.y - 52) / 36; return `<ellipse cx="${ex}" cy="141" rx="8.5" ry="6.5" fill="#fff" stroke="${C.skinD}" stroke-width="1"/>` + circ(P(ex + dx * 4.8, 141 + dy * 3), 3.6, "#3b2f2a"); };
  s += eyeAt(108) + eyeAt(132) + `<path d="M114 155 q6 3 12 0" stroke="#7a4a3a" stroke-width="2" fill="none"/>`;
  const hand = pursuit && green ? { at: P(184, 118), press: Math.sin(Math.min(1, (u - 0.58) / 0.06) * Math.PI), tap: Math.min(1, (u - 0.58) / 0.08) } : null;
  return { svg: s, stage, hand };
}
DEMO.saccades = { p: "Your eyes", say: "Keep your head still. Look at the cross, then move only your eyes to the dot and read its letter.", custom: (u) => eyes(u, false), dur: 5, st: ["Look at the cross", "Jump your eyes to the dot"] };
DEMO.pursuits = { p: "Your eyes", say: "Keep your head still. Follow the moving dot with your eyes. Tap when it turns green.", custom: (u) => eyes(u, true), dur: 6, st: ["Follow the dot", "Green: tap!"] };

// ---------------------------------------------------------------- therapy sessions and two-handed tasks
// Mirror therapy from above: the mirror stands between the arms, facing the strong one; the weaker arm hides
// behind it, and its reflection seems to move.
function mirrorScene(u) {
  const k = (Math.sin(TAU * u - Math.PI / 2) + 1) / 2; // open, close, open
  const handTop = (cx, faint) => { const o = faint ? ' opacity=".35" stroke-dasharray="4 4"' : ""; let s = seg(P(cx, 168), P(cx, 120), 22, faint ? "#9aa3ad" : C.shirt) + `<ellipse cx="${cx}" cy="104" rx="17" ry="20" fill="${faint ? "#d9dee2" : C.skin}"${o}/>`;
    [-11, -4, 3, 10].forEach((dx) => { s += seg(P(cx + dx, 92), P(cx + dx * (1 + 0.3 * (1 - k)), lerp(62, 88, k)), 6.5, faint ? "#d9dee2" : C.skin); }); s += seg(P(cx + 15, 106), P(lerp(cx + 32, cx + 14, k), lerp(90, 98, k)), 7, faint ? "#d9dee2" : C.skin); return s; };
  let s = rect(10, 30, 220, 140, 10, C.wood, 'opacity=".45"');
  s += handTop(64, false) + handTop(176, true);
  s += rect(116, 34, 8, 128, 3, "#b8d4e8") + rect(112, 34, 4, 128, 2, "#e6f2fb");
  s += `<g opacity=".6">${seg(P(112, 104), P(92, 104), 0.1, "#fff")}</g>`;
  return { svg: s, stage: k > 0.5 ? 1 : 0, ring: P(64, 104) };
}
DEMO.mirror = { p: "Both arms", say: "Hide your weaker arm behind the mirror. Move both arms and watch your strong arm in the mirror.", custom: mirrorScene, dur: 4, st: ["Look in the mirror", "Open and close both hands"], sided: true };
function imagery(u) {
  const S = V.side(L.seated({ sh: 15, el: 75 })), k = (Math.sin(TAU * u - Math.PI / 2) + 1) / 2;
  const mini = V.side(L.seated({ sh: lerp(20, 140, k), el: lerp(80, 140, k), hip: [98, 106] }));
  let s = L.chair(L.seated({})) + L.floor() + S.svg;
  // eyes closed: a small line over the open eye
  s += `<path d="M${f1(S.pts.head.x + 2)} ${f1(S.pts.head.y - 2)} h8" stroke="${C.skinD}" stroke-width="3"/>`;
  s += circ(P(152, 36), 4, "#fff", 'stroke="#c3cfd4"') + circ(P(160, 26), 6, "#fff", 'stroke="#c3cfd4"');
  s += `<ellipse cx="196" cy="40" rx="40" ry="36" fill="#fff" stroke="#c3cfd4" stroke-width="2"/>`;
  s += `<g transform="translate(150 6) scale(0.42)">${mini.svg}</g>`;
  return { svg: s, stage: 0 };
}
DEMO.imagery = { p: "Your mind", say: "Sit still and close your eyes if you like. Picture the move in your mind, then try it when the voice asks.", custom: imagery, dur: 4, st: ["Picture the move", "Picture the move"] };
function buttonsScene(u) {
  const k = ease(Math.min(1, Math.max(0, (u - 0.15) / 0.6)));
  let s = rect(60, 10, 120, 160, 16, "#6fa8dc") + `<line x1="120" y1="10" x2="120" y2="170" stroke="#5a8fc0" stroke-width="3"/>`;
  [40, 84, 128].forEach((y, n) => { s += rect(124, y - 3, 14, 6, 3, "#3d6d99"); if (n) s += circ(P(110, y), 6, "#f4f4f4", 'stroke="#c3cfd4"'); });
  const b = P(lerp(110, 131, k), 40); s += circ(b, 6, "#f4f4f4", 'stroke="#c3cfd4"');
  const pinch = (x, y, flip) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${flip ? -1 : 1} 1)"><ellipse cx="-16" cy="6" rx="16" ry="12" fill="${C.skin}"/><path d="M-6 -2 q8 -2 10 4" stroke="${C.skin}" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M-6 12 q8 2 10 -4" stroke="${C.skin}" stroke-width="7" stroke-linecap="round" fill="none"/></g>`;
  s += pinch(b.x - 8, b.y - 4, false) + pinch(150, 36, true);
  return { svg: s, stage: k > 0.6 ? 1 : 0, ring: b };
}
DEMO.buttons = { p: "Both hands", say: "Hold the edge of the cloth with one hand. Push the button through its hole with the other.", custom: buttonsScene, dur: 4.4, st: ["Hold the button", "Push it through"] };
function knifeScene(u) {
  const k = Math.sin(TAU * u * 2);
  let s = circ(P(120, 94), 62, "#fff", 'stroke="#c3cfd4" stroke-width="3"') + rect(96, 80, 50, 30, 10, "#c98b5a");
  s += seg(P(104, 160), P(104, 88), 5, "#9aa3ad") + [-6, 0, 6].map((dx) => seg(P(104 + dx, 92), P(104 + dx, 76), 2.5, "#9aa3ad")).join("") + `<ellipse cx="104" cy="164" rx="12" ry="9" fill="${C.skin}"/>`;
  const kx = 134 + k * 10; s += seg(P(kx + 10, 166), P(kx, 104), 5, "#5a6470") + `<path d="M${f1(kx)} 104 L${f1(kx - 3)} 80 Q${f1(kx + 4)} 82 ${f1(kx + 5)} 100 Z" fill="#b9c2ca"/>` + `<ellipse cx="${f1(kx + 11)}" cy="168" rx="12" ry="9" fill="${C.skin}"/>`;
  return { svg: s, stage: 1, ring: P(f1(kx), 100) };
}
DEMO.knifefork = { p: "Both hands", say: "Hold the food still with the fork. Cut small pieces, moving the knife back and forth.", custom: knifeScene, dur: 3, st: ["Fork holds, knife cuts", "Fork holds, knife cuts"] };

// ---------------------------------------------------------------- where the screen is
// Every demo shows the screen (with its camera) where the setup sheet puts it, labelled the same way each time.
// "back": the screen faces the person and we look from behind it (the camera sees what we see). "side": the screen
// in profile, its glass toward the person. "bar": the screen seen from above, ahead of the person. Positions are for
// the right side; a left-side demo mirrors them, but never the words.
const GLASS = "#7fb0e8", LENS = "#2fa36b", DEV = "#26313d"; // DEV: not the hand-held phone's colour, which tests look for
function devBack(x, y, phone) {
  if (phone) return `<path d="M${x - 10} ${y} L${x - 5} ${y - 8} H${x + 5} L${x + 10} ${y} Z" fill="#55626e"/>` +
    rect(x - 11, y - 40, 22, 34, 4, DEV, `stroke="${GLASS}" stroke-width="1.5"`) + circ(P(x, y - 34), 2, "#3a4756");
  return `<path d="M${x - 27} ${y} L${x - 22} ${y - 4} H${x + 22} L${x + 27} ${y} Z" fill="#55626e"/>` +
    rect(x - 22, y - 33, 44, 30, 4, DEV, `stroke="${GLASS}" stroke-width="1.5"`) + circ(P(x, y - 18), 3.5, "#3a4756");
}
// In profile, the glass toward dir (-1 = facing left). The camera is the green dot at the top of the glass.
function devSide(x, y, dir, phone) {
  const h = phone ? 30 : 28, hinge = P(x - dir * (phone ? 2 : 16), y - 3), top = add(hinge, P(-dir * (phone ? -4 : 6), -h));
  const g = (k) => add(lerpP(hinge, top, k), P(dir * 2.6, 0));
  let s = phone ? `<path d="M${x + 6 * dir} ${y} l${-8 * dir} -16" stroke="#55626e" stroke-width="2.5" stroke-linecap="round"/>` : rect(x - 19, y - 4, 38, 4, 2, "#55626e");
  s += seg(hinge, top, 4.5, DEV) + seg(g(0.12), g(0.86), 2, GLASS);
  const lens = g(0.94);
  return s + circ(lens, 2.6, DEV) + circ(lens, 1.3, LENS);
}
const lerpP = (a, b, k) => P(lerp(a.x, b.x, k), lerp(a.y, b.y, k));
function scrLabel(x, y, sub, anchor = "middle") {
  // keep the words inside the picture
  const w = Math.max(42, sub ? sub.length * 4.9 : 0);
  if (anchor === "middle") x = Math.max(4 + w / 2, Math.min(236 - w / 2, x));
  else if (anchor === "start") x = Math.min(x, 236 - w); else x = Math.max(x, 4 + w);
  const left = anchor === "middle" ? x - w / 2 : anchor === "start" ? x : x - w;
  return rect(left - 4, y - 8, w + 8, sub ? 26 : 16, 6, "#fff", 'fill-opacity=".88"') +
    text(x, y, "Screen", 12, DEV, 700, anchor) + (sub ? text(x, y + 11, sub, 9, "#5b6b78", 600, anchor) : "");
}
const sideTable = (x, y, floorY) => `<path d="M${x - 24} ${y} H${x + 24}" stroke="${C.wood}" stroke-width="6" stroke-linecap="round"/>` + (floorY ? `<path d="M${x} ${y} V${floorY}" stroke="${C.woodD}" stroke-width="4"/>` : "");
// The spot for each exercise, from its camera setup text ("Face the camera", "side-on", "to your side, low down" ...).
const SCR_AT = {
  front: { k: "back", x: 34, y: 160, sub: "in front of you" },
  frontR: { k: "back", x: 206, y: 160, sub: "in front of you" },
  fist: { k: "back", x: 34, y: 166, sub: "in front of you", surf: 1 },
  palmUp: { k: "back", x: 36, y: 148, sub: "in front of you" },
  fingers: { k: "back", x: 36, y: 166, sub: "in front of you", surf: 1 },
  flat: { k: "back", x: 32, y: 166, sub: "in front of you", surf: 1 },
  hsideFree: { k: "back", x: 206, y: 166, sub: "in front of you", surf: 1 },
  palm: { k: "side", x: 24, y: 112, dir: 1, sub: "palm faces it", stand: 1, lx: 30, ly: 52 },
  lyingFront: { k: "back", x: 34, y: 58, sub: "in front of you", surf: 1 },
  sideOn: { k: "back", x: 32, y: 160, sub: "at your side" },
  // Hip Three-Way turns between a side and a front picture: the screen keeps clear of the counter in each
  hip: { k: "back", x: 34, y: 160, sub: "beside you", front: { k: "back", x: 206, y: 160, sub: "beside you" } },
  bed: { k: "back", x: 34, y: 58, sub: "at your side", surf: 1 },
  ahead: { k: "side", x: 214, y: 100, dir: -1, sub: "in front of you", table: 1, lx: 200, ly: 120 },
  thought: { k: "side", x: 214, y: 100, dir: -1, sub: "in front of you", table: 1, lx: 206, ly: 124 },
  lowSeat: { k: "back", x: 32, y: 160, sub: "low, at your side" },
  low: { k: "back", x: 206, y: 160, sub: "low, at your side" },
  lowFront: { k: "side", x: 34, y: 160, dir: 1, sub: "low, at your side", lx: 40, ly: 112 },
  feet: { k: "back", x: 206, y: 150, sub: "at your feet" },
  wristSide: { k: "back", x: 34, y: 58, sub: "at your side", surf: 1 },
  wristAhead: { k: "side", x: 214, y: 112, dir: -1, sub: "in front of you", stand: 1, lx: 206, ly: 52 },
  top: { k: "bar" },
  topBar: { k: "bar", draw: 1 },
};
const SCR_IDS = {
  front: "sideraise cupmouth airplane scaption shrugs bladesqueeze drawsword lean sidereach trunkcircle kneeout standshift eartilt sidebendhold slalom",
  frontR: "pendulum balance", fist: "pour lock key wheel wristcircle jar fill sail sort", palmUp: "wiper", fingers: "thumbs", flat: "buttons knifefork",
  hsideFree: "putty curls clothespin coins", palm: "grip tippinch keypinch tripod", lyingFront: "clamshell sidelegs",
  sideOn: "lift push pressdown scappunch moon bowling spotlight sit2stand floor rock kneeext kneecurl minisquat leanhold kneelift penalty cycling chestup march",
  hip: "hip3way", bed: "slr heelslide bridge", ahead: "paint reachturn soup shake nod", thought: "imagery",
  lowSeat: "toetap", low: "heelraise anklepump foottilt ankletrace anklecircles gaspedal", lowFront: "anklerock", feet: "kneerolls",
  wristSide: "wristbend drawbridge scoophold", wristAhead: "maze steady", top: "gate tennis fruit twist crossreach neckturn gaze", topBar: "water simon mirror",
};
const SCREEN_OF = {};
Object.entries(SCR_IDS).forEach(([k, ids]) => ids.split(" ").forEach((id) => { SCREEN_OF[id] = k; }));
// The screen for one frame: drawn mirrored for a left-side demo, its words never mirrored.
function screenMark(id, flip, phone, view) {
  let at = SCR_AT[SCREEN_OF[id]]; if (!at) return "";
  if (view && at[view]) at = at[view];
  const X = (x) => (flip ? 240 - x : x);
  if (at.k === "bar") return (at.draw ? L.screenTop() : "") + circ(P(120, 18), 2.6, DEV) + circ(P(120, 18), 1.3, LENS) + scrLabel(176, 12, "", "start");
  const x = X(at.x);
  if (at.k === "back") {
    let s = at.surf ? `<path d="M${x - 32} ${at.y} H${x + 32}" stroke="${C.wood}" stroke-width="5" stroke-linecap="round"/>` : "";
    // near the top there is no room above it, so the words go beside it, toward the middle
    const lab = at.y < 80 ? (x < 120 ? scrLabel(x + 32, at.y - 24, at.sub, "start") : scrLabel(x - 32, at.y - 24, at.sub, "end")) : scrLabel(x, at.y - 58, at.sub);
    return s + devBack(x, at.y - (at.surf ? 2.5 : 1.5), phone) + lab;
  }
  const dir = flip ? -at.dir : at.dir;
  let s = at.table ? sideTable(x, at.y, L.FLOOR) : at.stand ? rect(x - 14, at.y, 28, 5, 2, C.woodD) + rect(x - 4, at.y + 5, 8, 26, 2, C.woodD) : "";
  return s + devSide(x, at.y - (at.table ? 3 : 0), dir, phone) + scrLabel(X(at.lx), at.ly, at.sub);
}

// ---------------------------------------------------------------- clips and the timeline
const ONE_SIDED = new Set(["shoulder", "shoulder blade", "elbow", "forearm", "wrist", "hand", "fingers", "thumb", "hip", "knee", "ankle"]);
const sided = (d) => !!(d && (d.sided || ONE_SIDED.has(d.p)));
const holds = (id) => { const g = RC.GUIDES && RC.GUIDES[id]; return !!g && (g.steps || []).some((s) => { const x = s.replace(/<[^>]+>/g, ""); return /\bhold\b/i.test(x) && !/hold (on|the|it like|your phone|the phone)/i.test(x); }); };
// Each demo is one or more clips. A pose clip: frames (start first), what to draw behind, arrow, the joint ring.
function clipsOf(id) {
  const d = DEMO[id]; if (!d) return [];
  if (d.screen || d.custom) return [{ kind: "scene", f: d.screen || d.custom, dur: d.dur || 5, st: d.st || ["Watch", "Do it"] }];
  if (id === "hip3way") return HIP3.map((c) => ({ kind: "pose", v: c.v, frames: [norm(c.v, c.a), norm(c.v, c.b)], arrow: c.arrow, props: c.props, j: c.j, k: c.k, t: c.t }));
  if (d.kf) {
    const prep = d.v === "fingers" ? (f) => prepFingers(norm("fingers", f)) : (f) => hprep(norm("hside", f));
    const out = [{ kind: "pose", v: d.v, frames: d.kf.map(prep), j: d.j, k: d.k, t: d.t, props: d.props, still: false }];
    if (d.then) out.push({ kind: "scene", f: d.then.f, dur: d.then.dur, st: d.then.st });
    return out;
  }
  if (d.pose) { const e = d.pose; return [{ kind: "pose", v: e.v, frames: [norm(e.v, e.a), norm(e.v, e.b)], arrow: e.arrow, props: e.props, j: d.j, k: d.k, t: e.t }]; }
  const e = ART[id]; if (!e) return [];
  const frames = e.still ? [norm(e.v, e.a)] : d.frames ? d.frames.map((f) => norm(e.v, Object.assign({}, e.a, f))) : [norm(e.v, e.a), norm(e.v, e.b)];
  return [{ kind: "pose", v: e.v, frames, arrow: d.arrow || e.arrow, props: e.props, j: d.j, k: d.k, t: e.still ? [e.still, e.still] : d.t || e.t, still: !!e.still, path: d.path && !e.still ? d.path : null }];
}
// Seconds for each part of a pose clip at normal speed.
const TM = { start: 1.0, move: 1.7, hold: 1.0, back: 1.4, rest: 0.5 };
function clipLen(c, hold) {
  if (c.kind === "scene") return c.dur;
  if (c.still) return 4;
  if (c.path) return TM.start + 3.2 + TM.rest;
  const n = c.frames.length - 1;
  return TM.start + n * (TM.move + (hold ? TM.hold : 0.35)) + TM.back + TM.rest;
}
// Where a pose clip is at time t: the pose, the stage (0 start, 1 move, 2 hold, 3 back) and the move's progress.
function poseAt(c, t, hold) {
  const F = c.frames;
  if (c.still) return { pose: F[0], stage: 2, hold: (t % 4) / 4 };
  if (t < TM.start) return { pose: F[0], stage: 0 };
  t -= TM.start;
  if (c.path) { if (t < 3.2) return { pose: wobble(F[0], c.path, ease(t / 3.2)), stage: 1, k: t / 3.2 }; return { pose: F[0], stage: 0 }; }
  const per = TM.move + (hold ? TM.hold : 0.35);
  for (let n = 1; n < F.length; n++) {
    if (t < TM.move) return { pose: mix(F[n - 1], F[n], ease(t / TM.move)), stage: 1, k: t / TM.move };
    t -= TM.move;
    if (t < per - TM.move) return { pose: F[n], stage: hold ? 2 : 1, hold: t / TM.hold };
    t -= per - TM.move;
  }
  if (t < TM.back) return { pose: mix(F[F.length - 1], F[0], ease(t / TM.back)), stage: 3 };
  return { pose: F[0], stage: 0 };
}
const ringAt = (pt, t) => pt ? `<circle cx="${f1(pt.x)}" cy="${f1(pt.y)}" r="${f1((pt.r || 13) + 2.5 * Math.sin(t * 6))}" fill="${RING}" fill-opacity=".16" stroke="${RING}" stroke-width="3"/>` : "";
// The dotted path of point k between the first and last frame.
function trail(c, k) {
  if (!k || c.frames.length < 2 || c.path) return "";
  const view = V[c.v], pts = [];
  for (let n = 0; n <= 14; n++) { const q = view(mix(c.frames[0], c.frames[c.frames.length - 1], ease(n / 14))).pts[k]; if (q) pts.push(q); }
  return pts.length > 1 ? `<polyline points="${pts.map((q) => `${f1(q.x)},${f1(q.y)}`).join(" ")}" fill="none" stroke="${RING}" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round" opacity=".7"/>` : "";
}
function holdBar(k, y = 6) {
  return rect(70, y, 100, 10, 5, "#dfe7ea") + rect(70, y, f1(100 * Math.max(0, Math.min(1, k))), 10, 5, GO);
}
// One frame of a demo as an SVG string. opts.side: "left" mirrors one-sided exercises; opts.camera: no phone in the hand;
// opts.device: "phone" draws the screen as a propped-up phone or tablet instead of a laptop.
function frame(id, t, opts = {}) {
  const d = DEMO[id], clips = clipsOf(id); if (!clips.length) return { svg: "", stage: 0, clip: 0 };
  const hold = holds(id), lens = clips.map((c) => clipLen(c, hold)), total = lens.reduce((a, b) => a + b, 0);
  let tt = ((t % total) + total) % total, ci = 0;
  while (tt >= lens[ci]) { tt -= lens[ci]; ci++; }
  const c = clips[ci], flip = opts.side === "left" && sided(d);
  let body = "", stage = 0, cap, over = "";
  if (c.kind === "scene") {
    const r = c.f(tt / c.dur);
    body = r.svg; stage = r.stage || 0; cap = c.st[stage] || c.st[0];
    if (r.hand && r.hand.at) body += ripple(r.hand.at.x, r.hand.at.y, r.hand.tap) + hand(r.hand.at.x, r.hand.at.y, r.hand.press || 0);
    if (r.ring) body += ringAt(r.ring, t);
    if (r.over) over = r.over(flip);
  } else {
    L.phoneless(opts.camera !== false);
    const view = V[c.v === "hand" && opts.camera !== false ? "fist" : c.v], A = view(c.frames[0]), last = c.frames[c.frames.length - 1], B = view(last);
    const at = poseAt(c, tt, hold), now = view(at.pose);
    const tx = at.pose._dx || 0, ty = at.pose._dy || 0;
    const props = c.props ? c.props(c.frames[0], A) : "";
    const ground = c.v === "side" || c.v === "front" ? L.floor() : "";
    const arrow = c.still ? "" : c.arrow ? c.arrow(A, B) : "";
    const arrowOn = at.stage === 1 || at.stage === 2 ? 1 : 0.35;
    body = props + ground + (c.frames.length > 1 && !c.path ? `<g opacity=".18">${A.svg}</g>` : "") + trail(c, c.k);
    body += `<g transform="translate(${f1(tx)} ${f1(ty)})">${now.svg}${ringAt(now.pts[c.j], t)}</g>`;
    body += arrow ? `<g opacity="${arrowOn}">${arrow}</g>` : "";
    stage = at.stage;
    const t2 = c.t || ["Start", "Move"];
    cap = stage === 0 ? t2[0] : stage === 2 ? (c.still ? t2[0] : "Hold") : stage === 3 ? "Back to the start" : t2[1];
    if (at.stage === 2 && at.hold != null) body += `<g transform="translate(${flip ? 240 : 0} 0) scale(${flip ? -1 : 1} 1)">${holdBar(at.hold, (SCR_AT[SCREEN_OF[id]] || {}).k === "bar" ? 26 : 6)}</g>`;
  }
  const mark = screenMark(id, flip, opts.device === "phone", c.v);
  const svg = (flip ? `<g transform="translate(240 0) scale(-1 1)">${body}</g>` : body) + mark + over;
  return { svg, stage, cap, clip: ci, clips: clips.length, total };
}
const has = (id) => clipsOf(id).length > 0;
// The caption: the body part (with the side for one-sided exercises) and the motion.
function label(id, side = "right") {
  const d = DEMO[id]; if (!d) return null;
  const S = side === "left" ? "Left" : "Right";
  const part = sided(d) && !/^[A-Z]/.test(d.p) ? `${S} ${d.p}` : d.p;
  return { part, say: d.say };
}
const totalOf = (id) => { const hold = holds(id); return clipsOf(id).reduce((a, c) => a + clipLen(c, hold), 0); };

// ---------------------------------------------------------------- in the page
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
const AGAIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M4 4.5v5.5h5.5z"/></svg>';
function mount(el, id, opts = {}) {
  if (!el || !has(id)) return null;
  const side = opts.side === "left" ? "left" : "right", lb = label(id, side), esc = RC.esc || ((s) => s);
  // on a phone or tablet by itself the screen in the picture is that device, propped up
  const device = opts.device || (RC.device && RC.device.touch ? "phone" : "laptop");
  el.innerHTML = `<figure class="dm"><div class="dm-stage"><span class="dm-step" aria-hidden="true"></span><svg viewBox="0 0 240 172" role="img" aria-label="${esc(lb.part + ": " + lb.say)}"></svg></div>` +
    `<figcaption class="dm-say"><b>${esc(lb.part)}:</b> ${esc(lb.say)}</figcaption>` +
    `<div class="dm-ctl"><button class="btn alt dm-play" type="button" aria-label="Pause">${PAUSE}<span>Pause</span></button><button class="btn alt dm-again" type="button">${AGAIN}<span>Again</span></button><button class="btn alt dm-slow" type="button" aria-pressed="false">Slower</button></div></figure>`;
  const svg = el.querySelector("svg"), step = el.querySelector(".dm-step"), playB = el.querySelector(".dm-play"), slowB = el.querySelector(".dm-slow");
  const reduce = RC.reduceMotion || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  let t = 0, last = 0, playing = !reduce, speed = 1, raf = 0, lastCap = "", lastDraw = -1;
  const total = totalOf(id);
  // Reduced motion: start paused on the moving part, so the picture still shows the motion.
  if (reduce) t = Math.min(total * 0.4, 2.2);
  const draw = () => {
    const f = frame(id, t, { side, camera: opts.camera, device });
    svg.innerHTML = f.svg;
    const cap = (f.clips > 1 ? `${f.clip + 1} of ${f.clips}: ` : "") + (f.cap || "");
    if (cap !== lastCap) { step.textContent = cap; lastCap = cap; }
  };
  const setPlaying = (on) => { playing = on; playB.innerHTML = on ? `${PAUSE}<span>Pause</span>` : `${PLAY}<span>Play</span>`; playB.setAttribute("aria-label", on ? "Pause" : "Play"); if (on) { last = 0; loop(); } };
  function loop(now) {
    cancelAnimationFrame(raf);
    if (!el.isConnected || !el.contains(svg) || !el.getClientRects().length) return; // the sheet was drawn again, closed or hidden (the exercise started)
    if (!playing) return;
    raf = requestAnimationFrame(loop);
    if (now == null || document.hidden) return;
    if (last) t += Math.min(0.1, (now - last) / 1000) * speed;
    last = now;
    if (now - lastDraw < 30) return; // about 30 frames a second is plenty
    lastDraw = now; draw();
  }
  playB.onclick = () => setPlaying(!playing);
  el.querySelector(".dm-again").onclick = () => { t = 0; draw(); setPlaying(true); };
  slowB.onclick = () => { speed = speed === 1 ? 0.5 : 1; slowB.setAttribute("aria-pressed", String(speed !== 1)); };
  draw(); setPlaying(playing);
  return { stop: () => setPlaying(false), get t() { return t; } };
}

RC.moveDemo = { has, frame, label, mount, totalOf, sided: (id) => sided(DEMO[id]), DEMO };
})();
