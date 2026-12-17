// Camera lab (camera.html): webcam skeleton + joint angles, optional phone pairing, and a recorder that
// puts both on one timeline. Experimental, lives on the feature/camera-pose branch.
(() => {
"use strict";
const RC = window.RC, B = RC.Body, Cam = RC.Camera, $ = (id) => document.getElementById(id);
const log = new B.SyncLog({ keepLandmarks: true });
const S = { rec: false, t0: 0, phone: false, frame: null, rest: null, q: [1, 0, 0, 0], raw: null, tilt: null, lastPhoneAt: 0 };

// ---------------------------------------------------------------- camera
$("camStart").addEventListener("click", async () => {
  $("camMsg").textContent = "Starting camera and loading the pose model…";
  try {
    await Cam.start({ video: $("vid"), canvas: $("ov"), model: $("model").value, mirror: $("mirror").checked, labels: $("labels").checked, smooth: $("smooth").checked });
    $("camMsg").textContent = "Tracking. Stand so your whole body is in view.";
    $("camStart").hidden = true; $("camStop").hidden = false;
  } catch (e) { $("camMsg").textContent = "Camera error: " + (e && e.message || e); }
});
$("camStop").addEventListener("click", async () => { await Cam.stop(); $("camStart").hidden = false; $("camStop").hidden = true; $("camMsg").textContent = "Camera stopped."; });
for (const id of ["mirror", "labels", "smooth"]) $(id).addEventListener("change", () => { Cam.opts.mirror = $("mirror").checked; Cam.opts.labels = $("labels").checked; Cam.opts.smooth = $("smooth").checked; $("wrap").classList.toggle("mir", $("mirror").checked); });
$("model").addEventListener("change", () => { if (Cam.running) $("camStart").click(); });
$("wrap").classList.add("mir");
// View toggle: the real camera image with the skeleton drawn on it, or just the stick figure (video hidden,
// e.g. for privacy or when the picture is distracting). Remembered in this browser.
{
  const sel = $("viewMode"), saved = (() => { try { return localStorage.getItem("mend.camView"); } catch (_) { return null; } })();
  if (saved === "stick" || saved === "video") sel.value = saved;
  const apply = () => { Cam.showVideo = sel.value !== "stick"; $("wrap").classList.toggle("stick", sel.value === "stick"); try { localStorage.setItem("mend.camView", sel.value); } catch (_) {} };
  sel.addEventListener("change", apply); apply();
}

// ---------------------------------------------------------------- second camera (the phone) + fusion
const Fu = RC.Fusion, clock = new Fu.ClockSync(), buf = new Fu.FrameBuffer(), cal = new Fu.Calibration({ need: 60 });
const V2 = { on: false, fps: 0, n: 0, t0: 0, last: null, use: true };
function onPhonePose(recv, m) {
  if (!Array.isArray(m.w) || m.w.length !== 33) return;
  const t = clock.update(recv, m.t);
  const w = m.w.map((p) => ({ x: p[0], y: p[1], z: p[2], v: p[3] }));
  const n = (m.n || []).map((p) => ({ x: p[0], y: p[1], v: 1 }));
  buf.push(t, w, n); V2.last = { t, w, n }; V2.on = true;
  V2.n++; if (!V2.t0) V2.t0 = recv; if (recv - V2.t0 >= 1) { V2.fps = V2.n / (recv - V2.t0); V2.n = 0; V2.t0 = recv; }
  drawView2();
}
function drawView2() {
  const c = $("ov2"), g = c.getContext("2d"), f = V2.last;
  g.clearRect(0, 0, c.width, c.height);
  if (!f || !f.n.length) return;
  g.lineWidth = 3; g.lineCap = "round";
  for (const [a, b] of B.BONES) { const p = f.n[a], q = f.n[b]; if (!p || !q || f.w[a].v < B.MIN_VIS || f.w[b].v < B.MIN_VIS) continue; g.strokeStyle = "#ffb703"; g.beginPath(); g.moveTo(p.x * c.width, p.y * c.height); g.lineTo(q.x * c.width, q.y * c.height); g.stroke(); }
  g.fillStyle = "#fff"; for (const i of B.BODY_POINTS) { const p = f.n[i]; if (p && f.w[i].v >= B.MIN_VIS) { g.beginPath(); g.arc(p.x * c.width, p.y * c.height, 3, 0, 7); g.fill(); } }
}
function fuseNow(f, t) {
  // Returns { world, angles, mode } for this camera frame: fused when the phone camera is live and calibrated.
  const other = V2.on && V2.use ? buf.at(t) : null;
  if (!other) { return { world: f.world, angles: f.angles, mode: "cam1" }; }
  if (!cal.locked) { cal.add(f.world, other); }
  if (!cal.q) return { world: f.world, angles: f.angles, mode: "cam1" };
  const world = Fu.fuse(f.world, other, cal.q);
  return { world, angles: B.jointAngles(world), mode: cal.locked ? "fused" : "fused (calibrating)", other };
}
setInterval(() => {
  const age = buf.last ? performance.now() / 1000 - buf.last.t : Infinity;
  if (age > 2) V2.on = false;
  $("cam2State").textContent = V2.on ? `Phone camera live · ${V2.fps.toFixed(0)} msg/s` : "Phone camera off. On the phone tap “Use phone as a camera”.";
  $("cam2State").className = V2.on ? "pill on" : "pill";
  $("calState").textContent = !V2.on ? "–" : cal.locked ? `Locked · spread ${cal.spread.toFixed(1)}°` : `Calibrating ${(cal.progress * 100).toFixed(0)}%${cal.spread != null ? " · spread " + cal.spread.toFixed(1) + "°" : ""}`;
}, 400);
$("calReset").addEventListener("click", () => cal.reset());
$("useFusion").addEventListener("change", (e) => { V2.use = e.target.checked; });

// ---------------------------------------------------------------- camera + phone sensor fusion
const LF = new RC.LimbFusion(), pclock = new Fu.ClockSync();
const fmtD = (v) => (v == null || !Number.isFinite(v) ? "–" : v.toFixed(1) + "°");
function telemetry() {
  const o = LF.out || {};
  $("tSide").textContent = LF.side ? (LF.side === "l" ? "left hand" : "right hand") : S.phone ? "move the phone to link it" : "phone not connected";
  $("tFused").textContent = o.ready ? fmtD(o.forearmIncl) : "–";
  $("tCam").textContent = o.ready ? fmtD(o.forearmInclCam) : "–";
  $("tPhone").textContent = o.ready ? fmtD(o.forearmInclPhone + o.offset) : "–";
  $("tElbow").textContent = o.ready ? fmtD(o.elbowFlex) : "–";
  $("tRot").textContent = o.ready ? fmtD(o.forearmRot) : "–";
  $("tAgree").textContent = o.agree != null ? "±" + o.agree.toFixed(1) + "°" : "–";
  $("tLag").textContent = LF.lagR != null ? Math.round(LF.lag * 1000) + " ms" : "–";
  $("tAxis").textContent = LF.axis ? `${LF.axis} · ${LF.offset.toFixed(1)}°` : "–";
}
setInterval(telemetry, 250);
Cam.decorate = (g, f, X, Y, px) => {
  const at = LF.phoneAt(f.lm); if (!at) return;
  const x = X(at), y = Y(at), w = px * 9, h = px * 15;
  g.fillStyle = "rgba(6,214,160,.25)"; g.strokeStyle = "#06d6a0"; g.lineWidth = px * 1.2;
  g.beginPath(); g.rect(x - w / 2, y - h / 2, w, h); g.fill(); g.stroke();
};

// ---------------------------------------------------------------- readout + recording
const rows = {};
function buildTable() {
  const tb = $("angles");
  const add = (id, label) => { const tr = document.createElement("tr"); tr.innerHTML = `<td>${label}</td><td class="v" id="a_${id}">–</td><td class="r" id="r_${id}">–</td>`; tb.appendChild(tr); rows[id] = tr; };
  for (const j of B.JOINTS) add(j.hinge ? j.id + "_flex" : j.id, j.label + (j.hinge ? " flexion" : ""));
  add("trunk_lean", "Trunk lean"); add("trunk_lateral", "Trunk side-lean"); add("trunk_forward", "Trunk forward/back");
  add("forearm_l_incl", "Left forearm vs vertical"); add("forearm_r_incl", "Right forearm vs vertical");
}
buildTable();
const seen = {}; // running min/max per row, for a live range-of-motion column
Cam.onFrame((f0, t) => {
  let f = f0, mode = "cam1";
  if (f0) { const r = fuseNow(f0, t); f = Object.assign({}, f0, { world: r.world, angles: r.angles }); mode = r.mode; f.other = r.other; }
  $("mode").textContent = mode;
  LF.addCamera(t, f0 ? f0.world : null);
  S.frame = f;
  $("fps").textContent = Cam.fps ? Cam.fps.toFixed(0) + " fps" : "";
  for (const id in rows) {
    const v = f ? f.angles[id] : null, el = $("a_" + id), rr = $("r_" + id);
    el.textContent = v == null ? "–" : v.toFixed(0) + "°";
    if (v != null) { const s = (seen[id] = seen[id] || { min: v, max: v }); s.min = Math.min(s.min, v); s.max = Math.max(s.max, v); rr.textContent = (s.max - s.min).toFixed(0) + "°"; }
  }
  if (S.rec && f) {
    const o = LF.out || {};
    const row = Object.assign({ fused: mode.startsWith("fused") ? 1 : 0 }, f.angles, {
      phone_hand: LF.side || "", fused_forearm_incl: o.ready ? o.forearmIncl : null, cam_forearm_incl: o.ready ? o.forearmInclCam : null,
      fused_elbow_flex: o.ready ? o.elbowFlex : null, phone_forearm_rot: o.ready ? o.forearmRot : null, agree_deg: o.agree });
    for (const j of B.JOINTS) row["2d_" + j.id] = f0.angles2d ? f0.angles2d[j.id] : null;
    for (const j of B.JOINTS) { row["camA_" + j.id] = f0.angles[j.id]; if (f.other) { const b2 = B.jointAngles(f.other)[j.id]; row["camB_" + j.id] = b2; } }
    log.addPose(t, row, f.world); $("recInfo").textContent = `Recording ${((t - S.t0)).toFixed(1)} s · ${log.pose.length} frames · ${log.phone.length} phone samples`; }
});
$("resetRom").addEventListener("click", () => { for (const k in seen) delete seen[k]; for (const id in rows) $("r_" + id).textContent = "–"; });

$("rec").addEventListener("click", () => {
  if (!S.rec) { log.clear(); S.t0 = performance.now() / 1000; S.rec = true; $("rec").textContent = "Stop recording"; $("rec").classList.add("on"); }
  else { S.rec = false; $("rec").textContent = "Start recording"; $("rec").classList.remove("on"); finishRec(); }
});
function finishRec() {
  $("recInfo").textContent = `Recorded ${log.pose.length} camera frames and ${log.phone.length} phone samples.`;
  $("dl").hidden = log.pose.length === 0; $("syncBox").hidden = log.phone.length < 30;
}
function download(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("dlCsv").addEventListener("click", () => download("reconnect-session.csv", log.toCSV(), "text/csv"));
$("dlJson").addEventListener("click", () => download("reconnect-session.json", JSON.stringify(log.toJSON()), "application/json"));

// Estimate the camera/phone time offset: best-matching phone signal against the chosen joint signal.
$("syncGo").addEventListener("click", () => {
  const joint = $("syncJoint").value;
  let best = null;
  for (const k of ["pitch", "roll", "yaw"]) { const r = log.estimateLag(joint, k); if (r && (!best || Math.abs(r.r) > Math.abs(best.r))) best = Object.assign(r, { key: k }); }
  if (!best) { $("syncOut").textContent = "Not enough movement in both signals. Record 10+ seconds of clear back-and-forth moves with the phone held or strapped to that limb."; return; }
  log.lag = best.lag;
  $("syncOut").textContent = `Best match: phone ${best.key} ↔ ${joint} (correlation ${best.r.toFixed(2)}). Phone clock shifted by ${(best.lag * 1000).toFixed(0)} ms; exports now use it.`;
});
{ const sel = $("syncJoint"); for (const j of B.JOINTS) { const id = j.hinge ? j.id + "_flex" : j.id; sel.add(new Option(j.label, id)); } for (const id of ["forearm_l_incl", "forearm_r_incl", "upperarm_l_incl", "upperarm_r_incl", "trunk_lateral", "trunk_forward"]) sel.add(new Option(id, id)); }

// ---------------------------------------------------------------- phone link (same pairing as the main app)
const Orient = RC.Orient, store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
let conn = null, relay = null, peer = null;
function onPhone(m) {
  if (!m || typeof m !== "object") return;
  S.lastPhoneAt = performance.now() / 1000; // any message (including the 2 s heartbeat) means the phone is still there
  if (m.type === "bye") { drop(); return; }
  if (m.type === "pose") { onPhonePose(performance.now() / 1000, m); setPhone(true); S.lastPhoneAt = performance.now() / 1000; return; }
  if (m.type === "cam") { if (!m.on) { V2.on = false; buf.clear(); } return; }
  if (m.type !== "m" || typeof m.b !== "number") return;
  const recv = performance.now() / 1000;
  S.lastPhoneAt = recv; S.raw = m;
  S.q = Orient.nlerp(S.q, Orient.quat(m.a || 0, m.b, m.g), 0.6);
  if (!S.rest) S.rest = Orient.frame(S.q);
  S.tilt = Orient.angles(S.q, S.rest);
  if (S.rec) log.addPhone(recv, m, S.tilt);
  LF.addPhone(typeof m.t === "number" ? pclock.update(recv, m.t) : recv, Orient.quat(m.a || 0, m.b, m.g), Array.isArray(m.gr) ? m.gr : null);
  setPhone(true);
  $("pPitch").textContent = S.tilt.pitch.toFixed(0) + "°"; $("pRoll").textContent = S.tilt.roll.toFixed(0) + "°"; $("pYaw").textContent = S.tilt.yaw.toFixed(0) + "°";
}
function setPhone(on) { if (S.phone === on) return; S.phone = on; $("phoneState").textContent = on ? "Phone connected" : "Phone not connected"; $("phoneState").className = on ? "pill on" : "pill"; }
function drop() { if (conn) { try { conn.close(); } catch (_) {} } conn = null; setPhone(false); }
setInterval(() => { if (S.phone && performance.now() / 1000 - S.lastPhoneAt > 6) drop(); }, 1000);
$("pCal").addEventListener("click", () => { S.rest = Orient.frame(S.q); });

function accept(c) {
  c.on("open", () => { if (conn && conn !== c) { try { conn.close(); } catch (_) {} } conn = c; S.lastPhoneAt = performance.now() / 1000; $("pStatus").textContent = "Phone paired."; setPhone(true); });
  c.on("data", onPhone);
  const gone = () => { if (conn === c) { conn = null; setPhone(false); $("pStatus").textContent = "Phone disconnected. Waiting for it to reconnect."; } };
  c.on("close", gone); c.on("error", gone);
}
function pair() {
  const code = store.get("mend.lab6") || String(Math.floor(100000 + Math.random() * 900000));
  store.set("mend.lab6", code);
  $("pCode").textContent = code;
  const url = new URL("phone.html", location.href).href.split("#")[0] + "?c=" + code;
  $("pUrl").textContent = url;
  if (window.qrcode) { const qr = window.qrcode(0, "M"); qr.addData(url); qr.make(); $("qrBox").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
  const RELAY = window.MEND_RELAY_URL || "";
  if (RELAY && window.MendRelay) {
    relay = window.MendRelay.host(RELAY, code, "lab-" + (Math.random().toString(36).slice(2)), {
      onOpen: () => { $("pStatus").textContent = "Waiting for your phone."; }, onDown: () => {}, onTaken: () => { store.set("mend.lab6", null); }, onConnection: accept,
    });
  }
  if (typeof window.Peer === "function") {
    peer = new window.Peer("mend-rehab-" + code, { debug: 0 });
    peer.on("open", () => { if (!conn) $("pStatus").textContent = "Waiting for your phone."; });
    peer.on("connection", accept);
    peer.on("error", () => {});
  }
}
pair();
window.addEventListener("beforeunload", () => { try { relay && relay.close(); } catch (_) {} try { peer && peer.destroy(); } catch (_) {} });
window.CamLab = { log, S, V2, cal, buf, onPhonePose, LF };
})();
