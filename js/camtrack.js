// Camera tracking inside the exercise screen (RC.CamTrack). The game keeps the stage; the camera sits in a small
// corner window so the patient (or whoever is helping) can see tracking is working.
//
// The laptop camera tracks the body. The paired phone (already the motion controller) adds its own orientation
// and gyroscope. RC.LimbFusion (js/imu.js) works out which hand holds the phone, syncs the two streams, and
// gives forearm and elbow angles that take the phone's precision and the camera's body context. A short
// summary is saved with each session.
//
// Needs: js/orient.js, js/bodypose.js, js/camera.js, js/imu.js. MediaPipe itself only loads when the camera is
// turned on.
(() => {
"use strict";
const RC = window.RC, B = RC.Body, Cam = RC.Camera, Orient = RC.Orient;
const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };

const T = {
  on: store.get("mend.cam.on", false), view: store.get("mend.cam.view", "video"),
  fusion: new RC.LimbFusion(), offs: [], offset: null, q: null,
  sess: null, starting: false, error: null,
};

// ---- phone stream (called from js/link.js for every motion message)
function phone(m) {
  if (!T.on || !Cam.running) return;
  const recv = performance.now() / 1000;
  let t = recv;
  if (typeof m.t === "number") { // phone clock -> ours: least-delayed (arrival - sent) seen lately
    T.offs.push(recv - m.t / 1000); if (T.offs.length > 300) T.offs.shift();
    T.offset = Math.min(...T.offs); t = m.t / 1000 + T.offset;
  }
  const q = Orient.quat(m.a || 0, m.b, m.g);
  const out = T.fusion.addPhone(t, q, Array.isArray(m.gr) ? m.gr : null);
  if (T.sess && out && out.ready) {
    const s = T.sess;
    track(s.fused, "forearmIncl", out.forearmIncl); track(s.fused, "elbowFlex", out.elbowFlex); track(s.fused, "forearmRot", out.forearmRot);
    if (out.agree != null) { s.agreeSum += out.agree; s.agreeN++; }
  }
}
function track(o, k, v) { if (v == null || !Number.isFinite(v)) return; const r = (o[k] = o[k] || { min: v, max: v }); r.min = Math.min(r.min, v); r.max = Math.max(r.max, v); }

// ---- camera frames
Cam.onFrame((f, t) => {
  if (!T.on) return;
  T.fusion.addCamera(t, f ? f.world : null);
  const s = T.sess;
  if (s) {
    s.frames++;
    if (f) {
      s.seen++;
      for (const j of B.JOINTS) track(s.cam, j.hinge ? j.id + "_flex" : j.id, f.angles[j.hinge ? j.id + "_flex" : j.id]);
      track(s.cam, "trunk_lean", f.angles.trunk_lean);
    }
  }
  status(f);
});
// Phone marker and the fused forearm reading, drawn on top of the skeleton.
Cam.decorate = (g, f, X, Y, px) => {
  const at = T.fusion.phoneAt(f.lm), o = T.fusion.out;
  if (!at) return;
  const x = X(at), y = Y(at), w = px * 9, h = px * 15;
  g.save(); g.translate(x, y);
  g.fillStyle = "rgba(6,214,160,.25)"; g.strokeStyle = "#06d6a0"; g.lineWidth = px * 1.2;
  g.beginPath(); g.roundRect ? g.roundRect(-w / 2, -h / 2, w, h, px * 2) : g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke();
  g.restore();
  if (o && o.ready && o.elbowFlex != null) {
    const s = `elbow ${Math.round(o.elbowFlex)}°`;
    g.font = `700 ${Math.max(13, Math.round(g.canvas.width / 40))}px system-ui, sans-serif`;
    g.lineWidth = px * 1.4; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(s, x + w, y - h / 2);
    g.fillStyle = "#06d6a0"; g.fillText(s, x + w, y - h / 2);
  }
};

let lastStatus = 0;
function status(f) {
  const now = performance.now();
  if (now - lastStatus < 250) return; // steady text, not a flicker
  lastStatus = now;
  const el = $("cpState"); if (!el) return;
  const o = T.fusion.out, phoneOn = RC.Input && RC.Input.phone;
  let text, tone;
  if (!f) { text = "Step into view"; tone = "warn"; }
  else if (!phoneOn) { text = `Camera only · ${Cam.model} · ${Math.round(Cam.fps)} fps`; tone = "ok"; }
  else if (!o || !o.side) { text = "Move the phone a little to link it"; tone = "warn"; }
  else if (!o.ready) { text = `Phone in ${o.side === "l" ? "left" : "right"} hand · calibrating`; tone = "warn"; }
  else {
    const ag = o.agree == null ? "" : ` · ±${o.agree.toFixed(1)}°`;
    text = `Phone in ${o.side === "l" ? "left" : "right"} hand · elbow ${o.elbowFlex == null ? "–" : Math.round(o.elbowFlex) + "°"}${ag}`;
    tone = o.agree != null && o.agree > 8 ? "warn" : "good";
  }
  el.textContent = text; el.dataset.tone = tone;
}

// ---- on/off, view, and lifetime tied to the exercise screen
async function startCam() {
  if (Cam.running || T.starting) return;
  T.starting = true; $("cpState").textContent = "Starting camera…"; $("camPip").hidden = false;
  try {
    await Cam.start({ video: $("cpVid"), canvas: $("cpOv"), model: store.get("mend.cam.model", "heavy"), mirror: true, labels: false });
    T.fusion.reset(); T.offs = []; T.error = null;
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
function applyView() { $("camPip").classList.toggle("stick", T.view === "stick"); $("cpView").textContent = T.view === "stick" ? "Show video" : "Stick figure"; }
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

// ---- per-session record (engine.js calls begin() when play starts and summary() when it saves)
function begin() { T.sess = T.on && Cam.running ? { frames: 0, seen: 0, cam: {}, fused: {}, agreeSum: 0, agreeN: 0, t0: performance.now() } : null; }
const R1 = (x) => Math.round(x);
const range = (r) => (r ? [R1(r.min), R1(r.max)] : null);
function summary() {
  const s = T.sess; if (!s || !s.frames) return null;
  const o = T.fusion.out || {};
  const out = {
    model: Cam.model, fps: R1(Cam.fps), inView: Math.round((100 * s.seen) / s.frames),
    phoneHand: o.side || null, agreeDeg: s.agreeN ? +(s.agreeSum / s.agreeN).toFixed(1) : null, lagMs: o.lag != null ? R1(o.lag * 1000) : null,
    fused: {}, cam: {},
  };
  for (const k in s.fused) out.fused[k] = range(s.fused[k]);
  for (const k of ["elbow_l_flex", "elbow_r_flex", "shoulder_l", "shoulder_r", "knee_l_flex", "knee_r_flex", "trunk_lean"]) if (s.cam[k]) out.cam[k] = range(s.cam[k]);
  return out;
}
// Readable lines for the session's "extra" list (shown in the log and the provider's table).
function extraLines(sum) {
  if (!sum) return [];
  const L = [];
  const fmt = (r) => (r ? `${r[0]}–${r[1]}°` : null);
  if (sum.fused.elbowFlex) L.push(["Elbow bend (camera + phone)", fmt(sum.fused.elbowFlex)]);
  if (sum.fused.forearmIncl) L.push(["Forearm lift (camera + phone)", fmt(sum.fused.forearmIncl)]);
  if (sum.fused.forearmRot) L.push(["Forearm turn (phone)", fmt(sum.fused.forearmRot)]);
  if (sum.cam.trunk_lean) L.push(["Trunk lean (camera)", fmt(sum.cam.trunk_lean)]);
  if (sum.agreeDeg != null) L.push(["Camera/phone agreement", `±${sum.agreeDeg}°`]);
  L.push(["Body in view", `${sum.inView}%`]);
  return L;
}

RC.CamTrack = { phone, begin, summary, extraLines, active: () => T.on && Cam.running, state: T };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
