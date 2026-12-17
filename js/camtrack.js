// Camera tracking inside the exercise screen (RC.CamTrack). The game keeps the stage; the camera sits in a small
// corner window so the patient (or whoever is helping) can see tracking is working.
//
// The laptop camera alone measures the body: for the exercises listed in BODY below, the measured joint angle
// drives the game ("Start with camera" on the setup sheet, or the Camera button during play). The phone's
// orientation is deliberately not used for body angles: how the phone sits in the hand, or a flick of the
// wrist, would throw them off. A short summary is saved with each session.
//
// Needs: js/bodypose.js, js/camera.js. MediaPipe itself only loads when the camera is turned on.
(() => {
"use strict";
const RC = window.RC, B = RC.Body, Cam = RC.Camera, Orient = RC.Orient;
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
// The angle driving the game, drawn as an arc at that joint.
Cam.decorate = (g, f, X, Y, px) => {
  const li = lastInput; if (!li || li.joint == null) return;
  const p = f.lm[li.joint]; if (!p) return;
  const x = X(p), y = Y(p), r = px * 14;
  g.strokeStyle = "#06d6a0"; g.lineWidth = px * 2; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  const s = Math.round(li.value) + "°";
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
  else if (lastInput) { text = `${lastInput.label} ${Math.round(lastInput.value)}° · ${lastInput.plane === "2d" ? "precise" : "camera"}`; tone = "good"; }
  else { text = `Tracking · ${Math.round(Cam.fps)} fps`; tone = "good"; }
  el.textContent = text; el.dataset.tone = tone;
}

// ---- on/off, view, and lifetime tied to the exercise screen
async function startCam() {
  if (Cam.running || T.starting) return;
  T.starting = true; $("cpState").textContent = "Starting camera…"; $("camPip").hidden = false;
  try {
    await Cam.start({ video: $("cpVid"), canvas: $("cpOv"), model: store.get("mend.cam.model", "heavy"), mirror: true, labels: false });
    T.error = null;
    if (!T.sess && RC.Game && RC.Game.state === "play") begin(); // turned on mid-exercise: record from now
  } catch (e) {
    T.error = (e && e.message) || String(e);
    $("cpState").textContent = /denied|NotAllowed/i.test(T.error) ? "Camera blocked: allow it in the address bar" : "Camera unavailable: " + T.error;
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
const BODY = {
  // Forward raise: measured in the picture when you're side-on to the camera (precise), else in 3D.
  lift: { kind: "arm", axis: "pitch", plane: "auto", label: "Arm raise", tip: "Turn sideways to the camera for the most accurate reading" },
  sideraise: { kind: "arm", axis: "roll", plane: "2d", label: "Arm out to the side" },
  airplane: { kind: "arm", axis: "roll", plane: "2d", label: "Arm out to the side" },
  // Elbow flexion (0 = straight arm, about 90 = forearm flat on the table, about 130 = hand at the mouth). The game
  // has its own targets for it (spec.body in js/games/arm.js), so the angle is also passed as `elbow`.
  cupmouth: { kind: "elbow", axis: "pitch", key: "elbow", plane: "auto", label: "Elbow bend", tip: "Turn your cup arm toward the camera" },
  leanhold: { kind: "trunkLean", axis: "pitch", plane: "3d", label: "Lean" },
  sidebendhold: { kind: "trunkSide", axis: "roll", plane: "2d", label: "Side bend" },
};
// Hip and knee exercises: js/camlegs.js.
const LEGS = RC.CamLegs ? RC.CamLegs.LEGS : {};
for (const [id, m] of Object.entries(LEGS)) BODY[id] = Object.assign({ kind: "leg", axis: "pitch", plane: "auto", tip: m.plane ? null : "Turn sideways to the camera" }, m, { label: m.name + " angle" });
const LEG_READ = {
  hip: (A, s) => A[`hip_${s}_flex`], hipOpen: (A, s) => A["hip_" + s], knee: (A, s) => A[`knee_${s}_flex`], kneeOpen: (A, s) => A["knee_" + s], spread: (A) => A.leg_spread,
};
// What the camera has to see, for the "out of view" message.
const needs = (def) => (LEGS[def.id] ? "your whole body, from shoulder to foot" : "your shoulder, elbow and hand");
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
function input(def) {
  const m = kindOf(def);
  if (!m || !T.on || !Cam.running) { lastInput = null; return null; }
  const f = Cam.last;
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
function begin() { lastGood = null; arms = null; drive = null; eased.v = null; T.sideOn = false; T.sess = T.on && Cam.running ? { frames: 0, seen: 0, cam: {}, fused: {}, agreeSum: 0, agreeN: 0, t0: performance.now() } : null; }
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
