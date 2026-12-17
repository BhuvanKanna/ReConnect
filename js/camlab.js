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
Cam.onFrame((f, t) => {
  S.frame = f;
  $("fps").textContent = Cam.fps ? Cam.fps.toFixed(0) + " fps" : "";
  for (const id in rows) {
    const v = f ? f.angles[id] : null, el = $("a_" + id), rr = $("r_" + id);
    el.textContent = v == null ? "–" : v.toFixed(0) + "°";
    if (v != null) { const s = (seen[id] = seen[id] || { min: v, max: v }); s.min = Math.min(s.min, v); s.max = Math.max(s.max, v); rr.textContent = (s.max - s.min).toFixed(0) + "°"; }
  }
  if (S.rec && f) { log.addPose(t, f.angles, f.world); $("recInfo").textContent = `Recording ${((t - S.t0)).toFixed(1)} s · ${log.pose.length} frames · ${log.phone.length} phone samples`; }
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
  if (m.type === "bye") { drop(); return; }
  if (m.type !== "m" || typeof m.b !== "number") return;
  const recv = performance.now() / 1000;
  S.lastPhoneAt = recv; S.raw = m;
  S.q = Orient.nlerp(S.q, Orient.quat(m.a || 0, m.b, m.g), 0.6);
  if (!S.rest) S.rest = Orient.frame(S.q);
  S.tilt = Orient.angles(S.q, S.rest);
  if (S.rec) log.addPhone(recv, m, S.tilt);
  setPhone(true);
  $("pPitch").textContent = S.tilt.pitch.toFixed(0) + "°"; $("pRoll").textContent = S.tilt.roll.toFixed(0) + "°"; $("pYaw").textContent = S.tilt.yaw.toFixed(0) + "°";
}
function setPhone(on) { if (S.phone === on) return; S.phone = on; $("phoneState").textContent = on ? "Phone connected" : "Phone not connected"; $("phoneState").className = on ? "pill on" : "pill"; }
function drop() { if (conn) { try { conn.close(); } catch (_) {} } conn = null; setPhone(false); }
setInterval(() => { if (S.phone && performance.now() / 1000 - S.lastPhoneAt > 6) drop(); }, 1000);
$("pCal").addEventListener("click", () => { S.rest = Orient.frame(S.q); });

function accept(c) {
  c.on("open", () => { if (conn && conn !== c) { try { conn.close(); } catch (_) {} } conn = c; $("pStatus").textContent = "Phone paired."; setPhone(true); });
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
window.CamLab = { log, S };
})();
