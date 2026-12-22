// Camera tracking inside the exercise screen (RC.CamTrack). The game keeps the stage; the camera sits in a small
// corner window so the patient (or whoever is helping) can see tracking is working.
//
// The laptop camera alone measures the body: for the exercises listed in BODY below, the measured joint angle
// drives the game ("Start with camera" on the setup sheet, or the Camera button during play). The phone's
// orientation is deliberately not used for body angles: how the phone sits in the hand, or a flick of the
// wrist, would throw them off. A short summary is saved with each session.
//
// Hands: the grasp and pinch exercises (HANDS in js/cammoves.js) run only the hand tracker; the wrist exercises run
// it beside the body model, for the knuckles. Each exercise starts the camera with the models it needs.
//
// Needs: js/bodypose.js, js/camera.js, js/handmeasure.js. MediaPipe itself only loads when the camera is turned on.
(() => {
"use strict";
const RC = window.RC, B = RC.Body, Cam = RC.Camera, Orient = RC.Orient, HM = RC.HandMeasure;
const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };

const T = {
  on: store.get("mend.cam.on", false), view: store.get("mend.cam.view", "video"),
  sess: null, starting: false, error: null,
};

// ---- phone stream: not used for body angles (a flick of the wrist would throw them off). Kept as a no-op so
// js/link.js can keep calling it.
function phone() {}
function track(o, k, v) { if (v == null || !Number.isFinite(v)) return; const r = (o[k] = o[k] || { min: v, max: v }); r.min = Math.min(r.min, v); r.max = Math.max(r.max, v); }

// ---- camera frames
Cam.onFrame((f) => {
  if (!T.on) return;
  const s = T.sess;
  if (s) {
    s.frames++;
    if (f) {
      s.seen++;
      for (const j of B.JOINTS) { const k = j.hinge ? j.id + "_flex" : j.id; track(s.cam, k, f.angles[k]); }
      track(s.cam, "trunk_lean", f.angles.trunk_lean);
      if (lastInput) track(s.cam, "game", lastInput.value);
    }
  }
  status(f);
});
// Hand-only exercises have no body frames: count and report from the hand readings instead.
Cam.onHand((h) => {
  if (!T.on || Cam.opts.pose !== false) return;
  const s = T.sess, main = h && h.hands.length ? h.hands : null;
  if (s) { s.frames++; if (main) s.seen++; if (lastInput && !lastInput.stale) track(s.cam, "game", lastInput.value); }
  status(main ? true : null);
});
// Hand exercises: ring the fingertips being measured.
const HAND_RING = { open: [8, 12, 16, 20], tip: [4, 8], key: [4, 6], tripod: [4, 8, 12], trot: [2, 4] };
Cam.decorateHand = (g, X, Y, px) => {
  const li = lastInput; if (!li || !li.hand || li.stale) return;
  const L = li.hand.lm;
  g.strokeStyle = "#06d6a0"; g.lineWidth = px * 1.6;
  for (const i of HAND_RING[li.read] || []) { g.beginPath(); g.arc(X(L[i]), Y(L[i]), px * 6, 0, Math.PI * 2); g.stroke(); }
};
// The angle driving the game, drawn as an arc at that joint.
Cam.decorate = (g, f, X, Y, px) => {
  const li = lastInput; if (!li || li.joint == null || li.hand) return;
  const p = f.lm[li.joint]; if (!p) return;
  const x = X(p), y = Y(p), r = px * 14;
  g.strokeStyle = "#06d6a0"; g.lineWidth = px * 2; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  if (li.unit === "") return; // pointer games: the ring is enough
  const s = Math.round(Math.abs(li.value)) + (li.unit || "°");
  g.font = `800 ${Math.max(14, Math.round(g.canvas.width / 30))}px system-ui, sans-serif`; g.textBaseline = "middle";
  g.lineWidth = px * 1.6; g.strokeStyle = "rgba(0,0,0,.85)"; g.strokeText(s, x + r + px * 2, y);
  g.fillStyle = "#06d6a0"; g.fillText(s, x + r + px * 2, y);
};

let lastStatus = 0;
function status(f) {
  const now = performance.now();
  if (now - lastStatus < 250) return; // steady text, not a flicker
  lastStatus = now;
  const el = $("cpState"); if (!el) return;
  let text, tone;
  if (!f) { text = "Step into view"; tone = "warn"; }
  else if (lastInput && lastInput.stale) { text = `Keep your ${lastInput.what} in view`; tone = "warn"; }
  else if (lastInput && lastInput.tip) { text = `${lastInput.label} ${Math.round(lastInput.value)}° · ${lastInput.tip}`; tone = "warn"; }
  else if (lastInput && lastInput.unit === "") { text = lastInput.label; tone = "good"; } // pointer: no number to show
  else if (lastInput && lastInput.hand && lastInput.unit === "") { text = `Hand found · ${Math.round(Cam.handFps)} readings/s`; tone = "good"; }
  else if (lastInput) { text = `${lastInput.label} ${Math.round(Math.abs(lastInput.value))}${lastInput.unit || "°"}`; tone = "good"; }
  else { text = `Tracking · ${Math.round(Cam.fps)} fps`; tone = "good"; }
  el.textContent = text; el.dataset.tone = tone;
}

// ---- on/off, view, and lifetime tied to the exercise screen
// The models an exercise needs: the body model, the hand tracker, or both (the wrist exercises).
function wants(def) {
  const m = kindOf(def);
  if (m && (m.kind === "hand" || m.kind === "handmap")) return { pose: false, hands: true };
  if (m && m.hands) return { pose: true, hands: true, rtm: false }; // the hand tracker does the fine work; keep the GPU for it
  return { pose: true, hands: false };
}
const currentDef = () => RC.Game && RC.Game.current && RC.Game.current.def;
const sameModels = (w) => Cam.opts.pose !== false === w.pose && !!Cam.opts.hands === w.hands;
async function startCam() {
  if (Cam.running || T.starting) return;
  T.starting = true; $("cpState").textContent = "Starting camera…"; $("camPip").hidden = false;
  try {
    const w = wants(currentDef());
    await Cam.start(Object.assign({ video: $("cpVid"), canvas: $("cpOv"), model: store.get("mend.cam.model", "heavy"), mirror: true, labels: false }, w));
    T.error = null;
    if (!T.sess && RC.Game && RC.Game.state === "play") begin(); // turned on mid-exercise: record from now
  } catch (e) {
    T.error = (e && e.message) || String(e);
    $("cpState").textContent = /denied|NotAllowed/i.test(T.error) ? "Camera blocked: allow it in the address bar" : /NotFound|DevicesNotFound/i.test(T.error) ? "No camera found" : "Camera unavailable: " + T.error;
    $("cpState").dataset.tone = "warn";
  }
  T.starting = false;
}
async function stopCam() { await Cam.stop(); $("camPip").hidden = true; }
function renderBtn() { const b = $("btnCam"); if (b) { b.textContent = T.on ? "Camera on" : "Camera off"; b.setAttribute("aria-pressed", String(T.on)); } }
function applyView() { Cam.showVideo = T.view !== "stick"; $("camPip").classList.toggle("stick", T.view === "stick"); $("cpView").textContent = T.view === "stick" ? "Show video" : "Stick figure"; }
const playVisible = () => !$("vPlay").hidden;
function sync() { if (T.on && playVisible()) startCam(); else if (Cam.running) stopCam(); }

function init() {
  if (!$("btnCam")) return;
  $("btnCam").addEventListener("click", () => { T.on = !T.on; store.set("mend.cam.on", T.on); renderBtn(); sync(); });
  $("cpView").addEventListener("click", () => { T.view = T.view === "stick" ? "video" : "stick"; store.set("mend.cam.view", T.view); applyView(); });
  $("cpSize").addEventListener("click", () => $("camPip").classList.toggle("big"));
  new MutationObserver(sync).observe($("vPlay"), { attributes: true, attributeFilter: ["hidden"] });
  renderBtn(); applyView();
}

// ---- body angle for the game (engine.js calls this every frame while an exercise is playing). Camera only.
// Exercises whose game signal is a body angle the camera can see, measured from an anatomical zero (arm hanging
// = 0, upright trunk = 0) so it slots straight into the game's targets. Listed by id because each game's signal
// was checked. "plane": "2d" = measured in the picture (movement across the camera's view, most accurate),
// "3d" = the model's 3D estimate (movement toward the camera). Arm exercises follow whichever arm is raised.
const BODY = {};
// Everything else that moves (arm, wrist, trunk, head, ankle): js/cammoves.js, measured by js/cammeasure.js.
const MOVES = RC.CamMoves ? RC.CamMoves.MOVES : {};
for (const [id, m] of Object.entries(MOVES)) BODY[id] = Object.assign({ kind: m.handOnly ? "handmap" : "map", label: m.show ? m.show[0].toUpperCase() + m.show.slice(1) : m.name || null }, m);
// Games picked on the screen, with the hand as a pointer (optional: only when the patient chose the camera).
const POINT = RC.CamMoves ? RC.CamMoves.POINT : {};
for (const [id, m] of Object.entries(POINT)) BODY[id] = Object.assign({ kind: "map" }, m);
// Grasp and pinch exercises: the hand tracker only.
const HANDS = RC.CamMoves ? RC.CamMoves.HANDS : {};
for (const [id, m] of Object.entries(HANDS)) BODY[id] = Object.assign({ kind: "hand", sees: "your hand, palm toward the camera", label: "Hand" }, m);
// Hip and knee exercises: js/camlegs.js.
const LEGS = RC.CamLegs ? RC.CamLegs.LEGS : {};
for (const [id, m] of Object.entries(LEGS)) BODY[id] = Object.assign({ kind: "leg", axis: "pitch", plane: "auto", tip: m.plane ? null : "Turn sideways to the camera" }, m, { label: m.name + " angle" });
const LEG_READ = {
  hip: (A, s) => A[`hip_${s}_flex`], hipOpen: (A, s) => A["hip_" + s], knee: (A, s) => A[`knee_${s}_flex`], kneeOpen: (A, s) => A["knee_" + s], spread: (A) => A.leg_spread,
};
// What the camera has to see, for the "out of view" message.
const needs = (def) => (LEGS[def.id] ? "your whole body, from shoulder to foot" : BODY[def.id] && BODY[def.id].sees ? BODY[def.id].sees : "you");
function kindOf(def) { return (def && BODY[def.id]) || null; }
// Side-on to the camera: the shoulders look narrow next to the trunk's length.
function sideOn(f) {
  const L = f.lm, W = f.width || 16, H = f.height || 9, ok = (i) => L[i] && L[i].v >= B.MIN_VIS;
  if (!ok(11) || !ok(12) || !ok(23) || !ok(24)) return ok(11) !== ok(12); // only one shoulder visible: side-on
  const sw = Math.hypot((L[11].x - L[12].x) * W, (L[11].y - L[12].y) * H);
  const tl = Math.hypot(((L[11].x + L[12].x) - (L[23].x + L[24].x)) / 2 * W, ((L[11].y + L[12].y) - (L[23].y + L[24].y)) / 2 * H);
  if (!(tl > 0)) return false;
  // with a gap between "on" and "off" so the measurement doesn't flip back and forth near the edge
  T.sideOn = T.sideOn ? sw / tl < 0.5 : sw / tl < 0.4;
  return T.sideOn;
}
// The same for someone at a table, whose hips are hidden: shoulder width next to the height of the nose above them.
function sideOnSeated(f) {
  const L = f.lm, W = f.width || 16, H = f.height || 9, ok = (i) => L[i] && L[i].v >= B.MIN_VIS;
  if (!ok(11) || !ok(12)) return ok(11) !== ok(12);
  if (!ok(0)) return false;
  const sw = Math.hypot((L[11].x - L[12].x) * W, (L[11].y - L[12].y) * H), nh = ((L[11].y + L[12].y) / 2 - L[0].y) * H;
  if (!(nh > 0)) return false;
  T.sideOn = sw / nh < (T.sideOn ? 1 : 0.8);
  return T.sideOn;
}
let lastInput = null, lastGood = null, arms = null, drive = null;
const eased = { v: null, at: 0 };

// ---- the exercises in js/cammoves.js: each game signal comes from one named measurement (js/cammeasure.js)
const CM = RC.CamMeasure, P = (s, l) => (s === "l" ? l : l + 1);
const plane2 = (f) => (CM.sideOn(f) ? "2d" : "3d");
// The hand tracker's directions for the hand at this side's wrist, when it has a reading from about the same moment
// as the body frame (null otherwise: the body model's own hand points are used).
const handCache = { t: null, s: null, v: null };
function handAxes(f, s) {
  if (handCache.t === f.t && handCache.s === s) return handCache.v;
  const h = Cam.hand, wr = f.lm[P(s, 15)];
  let v = null;
  if (h && Math.abs(h.t - f.t) < 0.25 && wr && wr.v >= CM.MIN_VIS) { const hand = HM.pick(h.hands, wr, (f.width || 16) / (f.height || 9)); v = hand ? HM.axes(hand.world) : null; }
  handCache.t = f.t; handCache.s = s; handCache.v = v;
  return v;
}
// A reading measured from where the patient started (head nod, sitting taller): the middle of the first 15 readings.
function fromStart(st, k, v) {
  if (v == null) return null;
  const q = ((st.base = st.base || {})[k] = st.base[k] || []);
  if (q.length < 15) { q.push(v); return 0; }
  if (q.mid == null) q.mid = q.slice().sort((a, b) => a - b)[7];
  return v - q.mid;
}
// Where the hand rests: the lowest it has been in the last 8 seconds (picture y grows downward).
function restY(st, y, t) { const h = (st.ys = st.ys || []); h.push([t, y]); while (t - h[0][0] > 8) h.shift(); return Math.max(...h.map((p) => p[1])); }
function cupShare(f, s, st) { const y = CM.handY(f, s); return CM.handToMouth(f, s, y == null ? st.restY : (st.restY = restY(st, y, f.t))); }
// name -> (frame, side, state) -> number | null. Units as listed at the top of js/cammoves.js.
const MEASURE = {
  elev: (f, s) => CM.elevation(f, s, plane2(f)),
  press: (f, s) => { const e = CM.elbow(f, s, plane2(f)); return e == null ? null : -Math.max(0, 140 - e); },
  handX: (f, s) => { const h = CM.hand(f, s); return h ? h.x * 60 : null; },
  handY: (f, s) => { const h = CM.hand(f, s); return h ? h.y * 60 : null; },
  cup: (f, s, st) => { const v = cupShare(f, s, st); return v == null ? null : v * 100; },
  cup60: (f, s, st) => { const v = cupShare(f, s, st); return v == null ? null : v * 60; },
  swing: CM.armSwing, fout: CM.forearmOut, fturn: CM.forearmTurn, aout: CM.armOut, eback: CM.elbowBack, punch: CM.punchReach,
  rot: (f, s) => CM.forearmRot(f, s, handAxes(f, s)), wflex: (f, s) => CM.wristFlex(f, s, handAxes(f, s)), wdev: (f, s) => CM.wristDev(f, s, handAxes(f, s)),
  wheel: (f) => CM.wheel(f), tfwd: (f) => CM.trunkForward(f), tside: (f) => CM.trunkSide(f), tturn: (f) => CM.trunkTurn(f),
  ttall: (f, s, st) => { const v = CM.trunkForward(f); return fromStart(st, "ttall", v == null ? null : -v); },
  shift: (f) => { const v = CM.weightShift(f); return v == null ? null : v * 60; },
  shrug: (f, s, st) => fromStart(st, "shrug", CM.shoulderRise(f)),
  hturn: (f) => CM.headTurn(f), hnod: (f, s, st) => fromStart(st, "hnod", CM.headPitch(f)), htilt: (f) => CM.headTilt(f),
  ankle: CM.ankle, heel: CM.heelLift, fout2: CM.footOut, kroll: (f) => CM.kneeRoll(f),
  hspeed: (f, s, st) => (st.hs = st.hs || CM.speedMeter(3))(f, P(s, 15), f.t),
  fspeed: (f, s, st) => (st.fs = st.fs || CM.speedMeter(3))(f, P(s, 31), f.t),
  // repetitions so far (a count, not an angle): mapInput turns each new one into a short tap
  pumps: (f, s, st) => (st.pc = st.pc || CM.swingCounter(st.amp || 20))(CM.ankle(f, s)),
  heelRaises: (f, s, st) => (st.hc = st.hc || CM.swingCounter(st.amp || 9))(CM.heelLift(f, s)),
  shrugs: (f, s, st) => (st.sc = st.sc || CM.swingCounter(st.amp || 7))(CM.shoulderRise(f)),
  squeezes: (f, s, st) => (st.bc = st.bc || CM.swingCounter(st.amp || 15))(CM.elbowBack(f, s)),
  punches: (f, s, st) => (st.pu = st.pu || CM.swingCounter(st.amp || 6))(CM.punchReach(f, s)),
};
const COUNTS = new Set(["pumps", "heelRaises", "shrugs", "squeezes", "punches"]);
// The landmark to circle in the camera window for each measurement (left side; right = +1). 0 = the nose.
const RING = { elev: 11, swing: 11, aout: 11, press: 13, fout: 13, fturn: 13, eback: 13, squeezes: 13, punch: 15, punches: 15, handX: 15, handY: 15, cup: 15, cup60: 15, rot: 15, wflex: 15, wdev: 15, hspeed: 15, wheel: 16, ankle: 27, heel: 29, pumps: 27, heelRaises: 29, fout2: 27, fspeed: 31, kroll: 25, shrug: 11 };
const SIDED = new Set(["elev", "press", "handX", "handY", "cup", "cup60", "swing", "fout", "fturn", "eback", "squeezes", "punch", "punches", "aout", "rot", "wflex", "wdev", "hspeed", "ankle", "heel", "pumps", "heelRaises", "fout2", "fspeed"]);
let mst = {}; // per-session state for the measurements (start readings, rest height, speed)
function measureAll(m, f, S) {
  if (mst.ft === f.t && mst.vals) return mst.vals; // one camera frame, many game frames: measure once
  mst.amp = S.amp; // the level's size, for the repetition counters
  const keys = Object.keys(m.axes), names = keys.map((k) => m.axes[k]), first = names[0];
  const own = S.side === "left" ? "l" : "r", other = own === "l" ? "r" : "l";
  let s = own;
  if (first === "elev") { // arm raises: whichever arm is up
    const l = MEASURE.elev(f, "l"), r = MEASURE.elev(f, "r");
    s = r == null || (l != null && l > r + 10) ? "l" : r != null && l != null && r > l + 10 ? "r" : mst.side || own;
  } else if (SIDED.has(first) && MEASURE[first](f, own, {}) == null && MEASURE[first](f, other, {}) != null) s = other; // that side hidden
  mst.side = s;
  const vals = {};
  keys.forEach((k, i) => { vals[k] = MEASURE[names[i]](f, s, mst); });
  mst.ft = f.t; mst.vals = vals; mst.joint = RING[first] == null ? 0 : SIDED.has(first) ? P(s, RING[first]) : RING[first];
  if (T.sess && SIDED.has(first)) T.sess.arm = s === "l" ? "Left" : "Right";
  return vals;
}
const glide = {}, counted = { n: 0, until: 0 };
function mapInput(def, m, f, S, now) {
  const keys = Object.keys(m.axes), main = keys[0];
  let vals = f ? measureAll(m, f, S) : null;
  if (vals && vals[main] != null) lastGood = { vals, joint: mst.joint, at: now };
  else if (lastGood && lastGood.vals && now - lastGood.at < 1500) vals = lastGood.vals; // brief dropout: hold, don't jump
  else vals = null;
  // A repetition the camera counted: a 0.2 s tap (the game takes one tap per press), timed here so a held reading
  // can't tap twice.
  for (const k of keys) {
    if (!COUNTS.has(m.axes[k]) || !vals || vals[k] == null) continue;
    if (vals[k] > counted.n) { counted.n = vals[k]; counted.until = now + 200; }
  }
  if (!vals) { lastInput = { stale: true, what: m.sees || "you", value: 0, label: m.label || def.name }; return null; }
  const out = { pitch: 0, roll: 0, yaw: 0, acc: 0 };
  for (const k of keys) {
    const v = vals[k]; if (v == null) continue;
    if (COUNTS.has(m.axes[k])) { out[k] = now < counted.until ? 10 : 0; continue; }
    if (k === "acc") { out.acc = v; continue; }
    // the camera reads ~10-20 times a second, the game draws 60: glide to each reading over ~70 ms
    const g = (glide[k] = glide[k] || { v: null, at: 0 }), dt = g.at ? Math.min(0.25, (now - g.at) / 1000) : 1;
    g.v = g.v == null || dt >= 0.25 ? v : g.v + (v - g.v) * (1 - Math.exp(-dt / 0.07)); g.at = now;
    out[k] = g.v;
  }
  out.demo = false;
  lastInput = { angles: out, value: vals[main], shown: out[main], joint: lastGood ? lastGood.joint : mst.joint, label: m.label || def.name, what: m.sees, plane: "camera", unit: m.unit != null ? m.unit : "°", stale: lastGood && now - lastGood.at > 300 };
  return lastInput;
}

// Grasp and pinch: one score a reading for the game (a.hand). A reading older than half a second means the hand is
// out of view: the game waits rather than guess.
let handT = null;
function handInput(m, now) {
  const h = Cam.hand, fresh = h && now / 1000 - h.t < 0.5;
  const hand = fresh ? HM.pick(h.hands, null, Cam.video ? (Cam.video.videoWidth || 16) / (Cam.video.videoHeight || 9) : 16 / 9) : null;
  const v = hand ? HM.read(m.read, hand) : null;
  if (v == null) { lastInput = { stale: true, what: m.sees, value: 0, label: m.label }; return null; }
  // one game update per reading: the game's counter times holds from the readings themselves
  const isNew = h.t !== handT; handT = h.t;
  lastInput = { angles: { pitch: 0, roll: 0, yaw: 0, acc: 0, hand: isNew ? v : null, demo: false }, value: v, shown: v, hand, read: m.read, label: m.label, what: m.sees, unit: "", stale: false };
  return lastInput;
}
// Motion exercises measured from the hand alone (handOnly in js/cammoves.js): the forearm turns, from the thumb.
// Zero is where the thumb pointed in the first second, when that was near straight up (the thumbs-up start), else
// straight up. Glides between readings like the body exercises.
const HAND_MEASURE = { trot: (hand, s) => HM.thumbRot(hand.world, s) };
let hzero = null;
function handMapInput(m, S, now) {
  const h = Cam.hand, fresh = h && now / 1000 - h.t < 0.5;
  const hand = fresh ? HM.pick(h.hands, null, Cam.video ? (Cam.video.videoWidth || 16) / (Cam.video.videoHeight || 9) : 16 / 9) : null;
  const s = S.side === "left" ? "l" : "r", keys = Object.keys(m.axes), main = keys[0];
  const vals = {};
  if (hand) for (const k of keys) vals[k] = HAND_MEASURE[m.axes[k]](hand, s);
  if (!hand || vals[main] == null) { lastInput = { stale: true, what: m.sees, value: 0, label: m.label }; return null; }
  if (h.t !== handT) { // a new reading: settle the zero over the first 15
    handT = h.t;
    const z = (hzero = hzero || { q: [], v: null });
    if (z.v == null) { z.q.push(vals[main]); if (z.q.length >= 15) { const mid = z.q.slice().sort((a, b) => a - b)[7]; z.v = Math.abs(mid) <= 30 ? mid : 0; } }
  }
  const zero = hzero && hzero.v != null ? hzero.v : 0, out = { pitch: 0, roll: 0, yaw: 0, acc: 0, demo: false };
  for (const k of keys) {
    const v = vals[k] == null ? null : vals[k] - (k === main ? zero : 0); if (v == null) continue;
    const g = (glide[k] = glide[k] || { v: null, at: 0 }), dt = g.at ? Math.min(0.25, (now - g.at) / 1000) : 1;
    g.v = g.v == null || dt >= 0.25 ? v : g.v + (v - g.v) * (1 - Math.exp(-dt / 0.07)); g.at = now;
    out[k] = g.v;
  }
  lastInput = { angles: out, value: vals[main] - zero, shown: out[main], hand, read: m.axes[main], label: m.label, what: m.sees, unit: "°", stale: false };
  return lastInput;
}
function input(def) {
  const m = kindOf(def);
  if (!m || !T.on || !Cam.running) { lastInput = null; return null; }
  const f = Cam.last;
  if (m.kind === "hand") return handInput(m, performance.now());
  if (m.kind === "handmap") return handMapInput(m, (RC.Game && RC.Game.inst && RC.Game.inst.S) || {}, performance.now());
  if (m.kind === "map") return mapInput(def, m, f, (RC.Game && RC.Game.inst && RC.Game.inst.S) || {}, performance.now());
  let plane = m.plane;
  if (plane === "auto") plane = f && (m.kind === "elbow" ? sideOnSeated(f) : sideOn(f)) ? "2d" : "3d";
  const A = f ? (plane === "2d" ? f.angles2d : f.angles) : null;
  const S = (RC.Game && RC.Game.inst && RC.Game.inst.S) || {};
  let v = null, joint = null, what = "body", legs = null;
  if (m.kind === "arm") {
    what = "arm";
    const l = A && A.shoulder_l, r = A && A.shoulder_r;
    if (l != null || r != null) { const left = r == null || (l != null && l > r); v = left ? l : r; joint = left ? 11 : 12; }
  } else if (m.kind === "elbow") {
    what = "shoulder, elbow and hand";
    if (!arms) arms = new B.ArmPicker(S.side);
    if (A) { const p = arms.pick(A.elbow_l_flex, A.elbow_r_flex, f.t); v = p.v; joint = p.side === "l" ? 13 : 14; if (T.sess) T.sess.arm = p.side === "l" ? "Left" : "Right"; }
  } else if (m.kind === "leg") {
    what = "whole body";
    if (A) {
      const l = LEG_READ[m.read](A, "l"), r = LEG_READ[m.read](A, "r");
      legs = { l, r };
      if (!arms) arms = new B.ArmPicker(S.side, m.read === "hip" ? 14 : 25, m.read === "hip" ? 6 : 10);
      const p = arms.pick(l, r, f.t), hip = m.read === "hip" || m.read === "hipOpen" || m.read === "spread";
      v = p.v; let s = p.side;
      if (m.drive === "march" && (l != null || r != null)) { s = r == null || (l != null && l > r) ? "l" : "r"; v = legs[s]; } // either knee counts
      joint = (hip ? 23 : 25) + (s === "l" ? 0 : 1);
      if (T.sess && m.drive !== "march" && m.read !== "spread") T.sess.arm = s === "l" ? "Left" : "Right";
    }
  } else if (m.kind === "trunkLean") { if (A && A.trunk_lean != null) { v = A.trunk_lean; joint = 0; } }
  else if (m.kind === "trunkSide") { if (A && A.trunk_lateral != null) { v = Math.abs(A.trunk_lateral); joint = 0; } }
  const now = performance.now();
  if (v != null) lastGood = { v, joint, at: now };
  else if (lastGood && now - lastGood.at < 1500) { v = lastGood.v; joint = lastGood.joint; } // brief dropout: hold, don't jump
  if (v == null) { lastInput = { stale: true, what, value: 0, label: m.label }; return null; }
  // The camera reads ~10 times a second; the game draws 60. Glide to each new reading over ~70 ms so the
  // game moves smoothly (value stays the measured number for the record).
  const dt = eased.at ? Math.min(0.25, (now - eased.at) / 1000) : 1;
  eased.v = eased.v == null || dt >= 0.25 ? v : eased.v + (v - eased.v) * (1 - Math.exp(-dt / 0.07));
  eased.at = now;
  const out = { [m.axis]: eased.v };
  if (m.key) out[m.key] = eased.v;
  if (m.kind === "leg") {
    if (!drive) drive = RC.CamLegs.driver(m);
    const raw = m.drive === "reach" || m.drive === "hold" ? eased.v : v; // the rest look at each reading as it comes
    Object.assign(out, { pitch: 0, acc: 0 }, drive(raw, legs && legs.l, legs && legs.r, f ? (m.drive === "pedal" || m.drive === "kick" ? f.t : now / 1000) : now / 1000, S));
  }
  out.demo = false; // a real movement, not the mouse
  lastInput = { angles: out, value: v, shown: eased.v, joint, label: m.label, what, plane, tip: plane === "3d" && m.tip ? m.tip : null, stale: v === (lastGood && lastGood.v) && now - lastGood.at > 300 };
  return lastInput;
}
// Turn the camera on from code (the setup sheet's "Start with camera").
function enable() { if (!T.on) { T.on = true; store.set("mend.cam.on", true); renderBtn(); } sync(); }
function disable() { T.on = false; store.set("mend.cam.on", false); renderBtn(); sync(); }

// ---- per-session record (engine.js calls begin() when play starts and summary() when it saves)
function begin() {
  const w = wants(currentDef());
  if (T.on && Cam.running && !T.starting && !sameModels(w)) { T.sess = null; stopCam().then(() => sync()); return; } // startCam calls begin() again
  handT = null; handCache.t = null; hzero = null;
  lastGood = null; arms = null; drive = null; eased.v = null; mst = {}; for (const k in glide) delete glide[k]; counted.n = 0; counted.until = 0; T.sideOn = false; T.sess = T.on && Cam.running ? { frames: 0, seen: 0, cam: {}, fused: {}, agreeSum: 0, agreeN: 0, t0: performance.now() } : null; }
const R1 = (x) => Math.round(x);
const range = (r) => (r ? [R1(r.min), R1(r.max)] : null);
function summary() {
  const s = T.sess; if (!s || !s.frames) return null;
  const out = { source: "camera", model: Cam.model, fps: R1(Cam.fps), inView: Math.round((100 * s.seen) / s.frames), cam: {} };
  for (const k of ["game", "shoulder_l", "shoulder_r", "elbow_l_flex", "elbow_r_flex", "knee_l_flex", "knee_r_flex", "trunk_lean"]) if (s.cam[k]) out.cam[k] = range(s.cam[k]);
  if (lastInput) out.measure = lastInput.label;
  if (s.arm) out.arm = s.arm;
  return out;
}
// Readable lines for the session's "extra" list (shown in the log and the provider's table).
function extraLines(sum) {
  if (!sum) return [];
  const L = [], fmt = (r) => (r ? `${r[0]}–${r[1]}°` : null);
  if (sum.cam.game) L.push([(sum.measure || "Measured range") + " (camera)", fmt(sum.cam.game)]);
  if (sum.arm) L.push(["Side measured", sum.arm]);
  if (sum.cam.shoulder_l) L.push(["Left shoulder (camera)", fmt(sum.cam.shoulder_l)]);
  if (sum.cam.shoulder_r) L.push(["Right shoulder (camera)", fmt(sum.cam.shoulder_r)]);
  if (sum.cam.trunk_lean) L.push(["Trunk lean (camera)", fmt(sum.cam.trunk_lean)]);
  L.push(["Body in view", `${sum.inView}%`]);
  return L;
}

RC.CamTrack = { phone, begin, summary, extraLines, input, kindOf, needs, enable, disable, active: () => T.on && Cam.running, driving: () => T.on && (Cam.running || T.starting), state: T };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
