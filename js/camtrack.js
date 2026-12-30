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
// Sides: an exercise measures the patient's own side (S.side) and stays on it. When that arm, leg or hand is out of
// view the game waits and says which one to show; it never borrows the other side's.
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
const HAND_RING = { open: [8, 12, 16, 20], tip: [4, 8], key: [4, 6], tripod: [4, 8, 12], trot: [5, 9, 13, 17], tlean: [5, 9, 13, 17], wave: [0, 9], circX: [5, 9, 13, 17] };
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
  else if (lastInput && lastInput.stale) { text = lastInput.wrong ? `That is your other hand. Use your ${lastInput.wrong}` : `Keep ${lastInput.what} in view`; tone = "warn"; }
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
    // A phone or tablet runs the front camera with a lighter setup: the "full" body model (it still steps down to
    // "lite" if slow), no RTMPose (a second large model that phones can't feed fast enough), a smaller picture
    // and fewer readings a second, so the game keeps its frame rate and the phone stays cool.
    const dev = RC.device || {}, light = dev.touch ? { rtm: false, width: 640, height: 480, maxHz: 15 } : {};
    await Cam.start(Object.assign({ video: $("cpVid"), canvas: $("cpOv"), model: store.get("mend.cam.model", dev.touch ? "full" : "heavy"), mirror: true, labels: false }, light, w, dev.touch ? { rtm: false } : {}));
    T.error = null;
    if (!T.sess && RC.Game && RC.Game.state === "play") begin(); // turned on mid-exercise: record from now
  } catch (e) {
    T.error = (e && e.message) || String(e);
    $("cpState").textContent = /denied|NotAllowed/i.test(T.error) ? (RC.device && RC.device.touch ? "Camera blocked: allow it in your browser's settings" : "Camera blocked: allow it in the address bar") : /NotFound|DevicesNotFound/i.test(T.error) ? "No camera found" : "Camera unavailable: " + T.error;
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
// "3d" = the model's 3D estimate (movement toward the camera). Every one measures the side being trained.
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
// What the camera has to see, for the "out of view" message. {side} in the tables is the side being trained.
const sideWord = () => (RC.patientSide && RC.patientSide() === "left" ? "left" : "right");
const seesOf = (m) => (m.sees || "you").replace(/\{side\}/g, sideWord());
const needs = (def) => (LEGS[def.id] ? "your whole body, from shoulder to foot" : BODY[def.id] ? seesOf(BODY[def.id]) : "you");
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
let lastInput = null, lastGood = null, drive = null;
const eased = { v: null, at: 0 };

// ---- the exercises in js/cammoves.js: each game signal comes from one named measurement (js/cammeasure.js)
const CM = RC.CamMeasure, P = (s, l) => (s === "l" ? l : l + 1);
// Whether the person is side-on, settled over several frames: the method (picture or 3D) doesn't flip back and forth.
function sideNow(f, st) {
  if (st.sideT !== f.t) {
    const on = CM.sideOn(f); st.sideT = f.t;
    st.sideV = st.sideV == null ? (on ? 1 : -1) : Math.max(-1, Math.min(1, st.sideV + (on ? 0.2 : -0.2)));
    st.side2 = st.side2 == null ? on : st.side2 ? st.sideV > -0.6 : st.sideV > 0.6;
  }
  return st.side2;
}
const plane2 = (f, st) => (sideNow(f, st) ? "2d" : "3d");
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
// `lim`: the start is taken as at most this far from the measurement's own zero, so someone who starts moving at once
// still has to go the whole way.
function fromStart(st, k, v, lim) {
  if (v == null) return null;
  const q = ((st.base = st.base || {})[k] = st.base[k] || []);
  if (q.length < 15) { q.push(v); return lim ? v - Math.max(-lim, Math.min(lim, q.slice().sort((a, b) => a - b)[q.length >> 1])) : 0; }
  if (q.mid == null) { q.mid = q.slice().sort((a, b) => a - b)[7]; if (lim) q.mid = Math.max(-lim, Math.min(lim, q.mid)); }
  return v - q.mid;
}
// fout2 (foot turned out) is measured from where the foot pointed at the start: with the camera at the side, the raw
// direction reads about 90 degrees before the foot has moved (Dec 30 2026).
// name -> (frame, side, state) -> number | null. Units as listed at the top of js/cammoves.js.
const MEASURE = {
  elev: (f, s, st) => CM.elevation(f, s, plane2(f, st)),
  press: (f, s, st) => { const e = CM.elbow(f, s, plane2(f, st)); return e == null ? null : -Math.max(0, 140 - e); },
  handX: (f, s) => { const h = CM.hand(f, s); return h ? h.x * 60 : null; },
  handY: (f, s) => { const h = CM.hand(f, s); return h ? h.y * 60 : null; },
  cup: (f, s, st) => { const v = CM.handToMouth(f, s, st); return v == null ? null : v * 100; },
  cup60: (f, s, st) => { const v = CM.handToMouth(f, s, st); return v == null ? null : v * 60; },
  push: (f, s, st) => CM.pushReach(f, s, sideNow(f, st), st), apart: CM.fistsApart,
  swing: CM.armSwing, fout: CM.forearmOut, fturn: (f, s, st) => CM.forearmTurn(f, s, sideNow(f, st)), aout: CM.armOut, punch: (f, s, st) => CM.punchReach(f, s, st),
  rot: (f, s) => CM.forearmRot(f, s, handAxes(f, s)), wflex: (f, s) => CM.wristFlex(f, s, handAxes(f, s)), wdev: (f, s) => CM.wristDev(f, s, handAxes(f, s)),
  wheel: (f) => CM.wheel(f), tfwd: (f) => CM.trunkForward(f), tside: (f) => CM.trunkSide(f), tturn: (f) => CM.trunkTurn(f),
  ttall: (f, s, st) => { const v = CM.trunkForward(f); return fromStart(st, "ttall", v == null ? null : -v); },
  shift: (f) => { const v = CM.weightShift(f); return v == null ? null : v * 60; },
  shrug: CM.shrugOf,
  hturn: (f) => CM.headTurn(f), hnod: (f, s, st) => fromStart(st, "hnod", CM.headPitch(f)), htilt: (f) => CM.headTilt(f),
  hflex: CM.hipSwing, habd: CM.hipOut,
  ankle: CM.ankle, heel: CM.heelLift, fout2: (f, s, st) => fromStart(st, "fout2", CM.footOut(f, s)), kroll: (f) => CM.kneeRoll(f),
  hspeed: (f, s, st) => (st.hs = st.hs || CM.speedMeter(3))(f, P(s, 15), f.t),
  fspeed: (f, s, st) => (st.fs = st.fs || CM.speedMeter(3))(f, P(s, 31), f.t),
  // repetitions so far (a count, not an angle): mapInput turns each new one into a short tap
  pumps: (f, s, st) => (st.pc = st.pc || CM.swingCounter(st.amp || 20))(CM.ankle(f, s)),
  heelRaises: (f, s, st) => (st.hc = st.hc || CM.swingCounter(st.amp || 9))(CM.heelLift(f, s)),
  punches: (f, s, st) => (st.pu = st.pu || CM.swingCounter(st.amp || 6))(CM.punchReach(f, s, st)),
};
const COUNTS = new Set(["pumps", "heelRaises", "punches"]);
// The landmark to circle in the camera window for each measurement (left side; right = +1). 0 = the nose.
const RING = { elev: 11, swing: 11, aout: 11, press: 13, fout: 13, fturn: 13, push: 15, apart: 15, punch: 15, punches: 15, handX: 15, handY: 15, cup: 15, cup60: 15, rot: 15, wflex: 15, wdev: 15, hspeed: 15, wheel: 16, hflex: 23, habd: 23, ankle: 27, heel: 29, pumps: 27, heelRaises: 29, fout2: 27, fspeed: 31, kroll: 25, shrug: 11 };
const SIDED = new Set(["elev", "press", "handX", "handY", "cup", "cup60", "swing", "fout", "fturn", "push", "apart", "shrug", "punch", "punches", "aout", "rot", "wflex", "wdev", "hspeed", "hflex", "habd", "ankle", "heel", "pumps", "heelRaises", "fout2", "fspeed"]);
let mst = {}; // per-session state for the measurements (start readings, rest height, speed)
function measureAll(m, f, S) {
  if (mst.ft === f.t && mst.vals) return mst.vals; // one camera frame, many game frames: measure once
  mst.amp = S.amp; // the level's size, for the repetition counters
  const keys = Object.keys(m.axes), names = keys.map((k) => m.axes[k]), first = names[0];
  const s = S.side === "left" ? "l" : "r"; // the side being trained, always
  const vals = {};
  keys.forEach((k, i) => { vals[k] = COUNTS.has(names[i]) ? MEASURE[names[i]](f, s, mst) : median(mst, k, MEASURE[names[i]](f, s, mst), m.med); });
  // `fromStart` (js/cammoves.js): the hold-still exercises measure from where the patient settled in the first second,
  // so a hand held a little low, or a body that leans a little at rest, starts in the middle of the circle
  if (m.fromStart) for (const k of keys) vals[k] = fromStart(mst, "z" + k, vals[k], m.fromStart === true ? 0 : m.fromStart);
  if (m.form) mst.issue = formNow(m, f, s, S);
  mst.ft = f.t; mst.vals = vals; mst.joint = RING[first] == null ? 0 : SIDED.has(first) ? P(s, RING[first]) : RING[first];
  if (T.sess && SIDED.has(first)) T.sess.arm = s === "l" ? "Left" : "Right";
  return vals;
}
// Form checks (`form` in js/cammoves.js): which apply, after what the provider allowed on the plan item.
function formChecks(m) {
  const it = (RC.Game && RC.Game.current && RC.Game.current.item) || {};
  return m.form.filter((k) => !(k === "hike" && it.allowHike === 1) && !(k === "elbow" && m.elbowChoice && it.elbow === 1));
}
let formSaid = {};
function formNow(m, f, s, S) {
  const st = (mst.form = mst.form || {}); st.plane = plane2(f, mst);
  const issue = CM.formIssue(f, s, st, formChecks(m));
  if (T.sess) T.sess.form = st.times;
  const now = performance.now();
  // said out loud (and shown on the stage) at most every 5 seconds for the same problem
  if (issue && RC.flash && !(formSaid[issue.key] > now - 5000)) { formSaid[issue.key] = now; RC.flash(issue.say, "", "warn"); }
  return issue;
}
const counted = { n: 0, until: 0 };
// ---- smoothing. The camera reads 10 to 20 times a second and the game draws 60, so the game glides to each reading
// over `m.tau` seconds (0.07 unless the table says otherwise). `m.med`: the middle of the last few readings, which
// drops a single wild one. `m.quiet`: movements smaller than this many degrees are taken as the reading trembling.
let glide = {};
function median(st, k, v, n) {
  if (!n || v == null) return v;
  const q = ((st.meds = st.meds || {})[k] = st.meds[k] || []); q.push(v); if (q.length > n) q.shift();
  return q.slice().sort((a, b) => a - b)[q.length >> 1];
}
function ease(k, v, now, m) {
  const g = (glide[k] = glide[k] || { v: null, at: 0, aim: v }), dt = g.at ? Math.min(0.25, (now - g.at) / 1000) : 1, q = m.quiet || 0;
  if (Math.abs(v - g.aim) > q) g.aim = v - Math.sign(v - g.aim) * q;
  g.v = g.v == null || dt >= 0.25 ? g.aim : g.v + (g.aim - g.v) * (1 - Math.exp(-dt / (m.tau || 0.07))); g.at = now;
  return g.v;
}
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
  if (!vals) { lastInput = { stale: true, what: seesOf(m), value: 0, label: m.label || def.name }; return null; }
  const out = { pitch: 0, roll: 0, yaw: 0, acc: 0 };
  for (const k of keys) {
    const v = vals[k]; if (v == null) continue;
    if (COUNTS.has(m.axes[k])) { out[k] = now < counted.until ? 10 : 0; continue; }
    if (k === "acc") { out.acc = v; continue; }
    out[k] = ease(k, v, now, m);
  }
  out.demo = false;
  lastInput = { angles: out, value: vals[main], shown: out[main], joint: lastGood ? lastGood.joint : mst.joint, label: m.label || def.name, what: seesOf(m), plane: "camera", unit: m.unit != null ? m.unit : "°", tip: mst.issue ? mst.issue.say.toLowerCase() : null, stale: lastGood && now - lastGood.at > 300 };
  return lastInput;
}

// Grasp and pinch: one score a reading for the game (a.hand). A reading older than half a second means the hand is
// out of view: the game waits rather than guess.
let handT = null, lock = null, lockSide = null, kst = {}; // kst: Key Pinch's widest knuckle line this session
const aspect = () => (Cam.video ? (Cam.video.videoWidth || 16) / (Cam.video.videoHeight || 9) : 16 / 9);
// The hand being trained, or null while it is out of view (or only the other one is in view).
function ownHand(S, now) {
  const h = Cam.hand, side = S.side === "left" ? "l" : "r";
  if (!lock || lockSide !== side) { lock = HM.sideLock(side); lockSide = side; }
  if (!h || now / 1000 - h.t >= 0.5) { lock.wrong = false; return null; }
  if (h.t !== lock.t) { lock.t = h.t; lock.hand = lock.pick(h.hands, aspect(), h.t); }
  return lock.hand;
}
// Said when the only hand in view is the one not being trained.
const wrongSide = () => (lock && lock.wrong ? `That is your other hand. This is for your ${sideWord()} hand.` : null);
const lost = (m) => { lastInput = { stale: true, wrong: lock && lock.wrong ? sideWord() + " hand" : null, what: seesOf(m), value: 0, label: m.label }; return null; };
function handInput(m, S, now) {
  const hand = ownHand(S, now), v = hand ? HM.read(m.read, hand, aspect()) : null, h = Cam.hand;
  if (v == null) return lost(m);
  // one game update per reading: the game's counter times holds from the readings themselves
  const isNew = h.t !== handT; handT = h.t;
  const turn = isNew && m.read === "key" ? HM.knuckleTurn(hand, aspect(), kst) : null; // Key Pinch: turning the key, from the picture
  const fit = isNew ? HM.fingers(m.read, hand.world, hand, aspect()) : null; // are the right fingers doing it (HandMeasure.fingers)
  lastInput = { angles: { pitch: 0, roll: 0, yaw: 0, acc: 0, hand: isNew ? v : null, turn, fit, demo: false }, value: v, shown: v, hand, read: m.read, label: m.label, what: seesOf(m), unit: "", stale: false };
  return lastInput;
}
// Motion exercises measured from the hand alone (handOnly in js/cammoves.js): forearm turns from the line across the knuckles, the wrist
// wiper from the raised hand, wrist circles from the hand pointing at the camera. Zero is where the hand was in the
// first second, when that was near the asked-for start (within 30 degrees), else the asked-for start itself.
const HAND_MEASURE = {
  trot: (hand, s) => HM.knuckleRot(hand.world, s), tlean: (hand, s) => HM.knuckleLean(hand.world, s),
  wave: (hand, s, st, t) => HM.wave(hand, aspect(), st, t),
  circX: (hand) => { const p = HM.pointing(hand.world); return p && p.x; }, circY: (hand) => { const p = HM.pointing(hand.world); return p && p.y; },
};
let hst = {}; // per-session: last values, zeros, smoothing
function handMapInput(m, S, now) {
  const hand = ownHand(S, now), s = S.side === "left" ? "l" : "r", keys = Object.keys(m.axes), main = keys[0], h = Cam.hand;
  if (!hand) return lost(m);
  if (h.t !== handT) { // a new reading: measure, and settle the zero over the first 15
    handT = h.t; hst.vals = {}; hst.zero = hst.zero || {};
    for (const k of keys) {
      const v = (hst.vals[k] = median(hst, k, HAND_MEASURE[m.axes[k]](hand, s, hst, h.t), m.med)); if (v == null) continue;
      const z = (hst.zero[k] = hst.zero[k] || { q: [], v: null });
      if (z.v == null) { z.q.push(v); if (z.q.length >= 15) { const mid = z.q.slice().sort((a, b) => a - b)[7]; z.v = Math.abs(mid) <= 30 ? mid : 0; } }
    }
    hst.aim = m.aim ? HM.pointing(hand.world) : null;
  }
  const vals = hst.vals;
  if (!vals || keys.some((k) => vals[k] == null)) return lost(m);
  const out = { pitch: 0, roll: 0, yaw: 0, acc: 0, demo: false };
  let raw = 0;
  for (const k of keys) { const v = vals[k] - (hst.zero[k].v || 0); if (k === main) raw = v; out[k] = ease(k, v, now, m); }
  // wrist circles only mean something with the hand pointing at the camera: say so, and let the game wait
  if (hst.aim) out.aim = hst.aim.aim > 0.45;
  lastInput = { angles: out, value: raw, shown: out[main], hand, read: m.axes[main], label: m.label, what: seesOf(m), unit: "°", tip: out.aim === false ? "point your hand at the camera" : null, stale: false };
  return lastInput;
}
function input(def) {
  const m = kindOf(def);
  if (!m || !T.on || !Cam.running) { lastInput = null; return null; }
  const f = Cam.last;
  if (m.kind === "hand") return handInput(m, (RC.Game && RC.Game.inst && RC.Game.inst.S) || {}, performance.now());
  if (m.kind === "handmap") return handMapInput(m, (RC.Game && RC.Game.inst && RC.Game.inst.S) || {}, performance.now());
  if (m.kind === "map") return mapInput(def, m, f, (RC.Game && RC.Game.inst && RC.Game.inst.S) || {}, performance.now());
  let plane = m.plane;
  if (plane === "auto") plane = f && sideOn(f) ? "2d" : "3d";
  const A = f ? (plane === "2d" ? f.angles2d : f.angles) : null;
  const S = (RC.Game && RC.Game.inst && RC.Game.inst.S) || {};
  let v = null, joint = null, what = "body", legs = null;
  if (m.kind === "leg") {
    const own = S.side === "left" ? "l" : "r";
    what = `your whole body, with your ${sideWord()} leg`;
    if (A) {
      const l = LEG_READ[m.read](A, "l"), r = LEG_READ[m.read](A, "r"), hip = m.read === "hip" || m.read === "hipOpen" || m.read === "spread";
      legs = { l, r };
      // the leg being trained; marching is the one exercise done with both legs in turn
      const s = m.drive === "march" && (l != null || r != null) ? (r == null || (l != null && l > r) ? "l" : "r") : own;
      v = legs[s]; joint = (hip ? 23 : 25) + (s === "l" ? 0 : 1);
      if (m.drive === "march") what = "your whole body, with both legs";
      else if (T.sess && m.read !== "spread") T.sess.arm = s === "l" ? "Left" : "Right";
      if (m.form && f && mst.legT !== f.t) { mst.legT = f.t; mst.issue = formNow(m, f, own, S); } // once a camera frame
    }
  }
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
  const tip = m.form && mst.issue ? mst.issue.say.toLowerCase() : plane === "3d" && m.tip ? m.tip : null;
  lastInput = { angles: out, value: v, shown: eased.v, joint, label: m.label, what, plane, tip, stale: v === (lastGood && lastGood.v) && now - lastGood.at > 300 };
  return lastInput;
}
// Turn the camera on from code (the setup sheet's "Start with camera").
function enable() { if (!T.on) { T.on = true; store.set("mend.cam.on", true); renderBtn(); } sync(); }
function disable() { T.on = false; store.set("mend.cam.on", false); renderBtn(); sync(); }

// ---- per-session record (engine.js calls begin() when play starts and summary() when it saves)
function begin() {
  const w = wants(currentDef());
  if (T.on && Cam.running && !T.starting && !sameModels(w)) { T.sess = null; stopCam().then(() => sync()); return; } // startCam calls begin() again
  handT = null; handCache.t = null; hst = {}; kst = {}; lock = null;
  lastGood = null; drive = null; eased.v = null; mst = {}; glide = {}; formSaid = {}; counted.n = 0; counted.until = 0; T.sideOn = false; T.sess = T.on && Cam.running ? { frames: 0, seen: 0, cam: {}, fused: {}, agreeSum: 0, agreeN: 0, t0: performance.now() } : null; }
const R1 = (x) => Math.round(x);
const range = (r) => (r ? [R1(r.min), R1(r.max)] : null);
function summary() {
  const s = T.sess; if (!s || !s.frames) return null;
  const out = { source: "camera", model: Cam.model, fps: R1(Cam.fps), inView: Math.round((100 * s.seen) / s.frames), cam: {} };
  for (const k of ["game", "shoulder_l", "shoulder_r", "elbow_l_flex", "elbow_r_flex", "knee_l_flex", "knee_r_flex", "trunk_lean"]) if (s.cam[k]) out.cam[k] = range(s.cam[k]);
  if (lastInput) out.measure = lastInput.label;
  if (s.arm) out.arm = s.arm;
  if (s.form && Object.keys(s.form).length) out.form = Object.assign({}, s.form);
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
  if (sum.form) L.push(["Form reminders (camera)", Object.entries(sum.form).map(([k, n]) => `${(CM.FORM[k] || { short: k }).short} ×${n}`).join(", ")]);
  L.push(["Body in view", `${sum.inView}%`]);
  return L;
}

RC.CamTrack = { phone, begin, summary, extraLines, input, kindOf, needs, wrongSide, enable, disable, active: () => T.on && Cam.running, driving: () => T.on && (Cam.running || T.starting), state: T };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
