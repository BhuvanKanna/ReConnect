// Phone as a second camera (phone.html, camera mode). The phone runs the same pose model as the computer and
// sends only landmarks over the existing pairing link, so no video leaves the phone and it works through the
// relay. Messages: { type:"pose", t: phone clock ms, w: [[x,y,z,v]*33] world metres, n: [[x,y]*33] image }.
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const RC = window.RC, Cam = RC.Camera;
let facing = "environment", lock = null, lastSent = 0, on = false;
const MIN_GAP = 1000 / 24; // ~24 messages a second at most

const r3 = (x) => Math.round(x * 1000) / 1000;
function onFrame(f) {
  if (!on) return;
  const now = performance.now();
  if (!f || now - lastSent < MIN_GAP || !window.__rcSend) return;
  lastSent = now;
  window.__rcSend({ type: "pose", t: Math.round(now * 10) / 10,
    w: f.world.map((p) => [r3(p.x), r3(p.y), r3(p.z), Math.round((p.v == null ? 1 : p.v) * 100) / 100]),
    n: f.lm.map((p) => [r3(p.x), r3(p.y)]) });
}
Cam.onFrame(onFrame);

async function begin() {
  $("btnCamStart").hidden = true;
  on = true; window.__rcShow("vCam"); $("camMsg").textContent = "Starting camera and loading the pose model…";
  try {
    await Cam.start({ video: $("camVid"), canvas: $("camOv"), model: "lite", mirror: false, labels: false, smooth: true, facing });
    $("camMsg").textContent = "Sending joint positions to the computer. Keep this screen on.";
    try { lock = navigator.wakeLock ? await navigator.wakeLock.request("screen") : null; } catch (_) {}
    window.__rcSend && window.__rcSend({ type: "cam", on: true, facing });
  } catch (e) { $("camMsg").textContent = "Camera error: " + ((e && e.message) || e); }
}
async function end() {
  on = false; await Cam.stop();
  try { lock && lock.release(); } catch (_) {} lock = null;
  window.__rcSend && window.__rcSend({ type: "cam", on: false });
  $("btnCamStart").hidden = false; $("camMsg").textContent = "Camera stopped. Tap Start camera to resume, or go back to the controller.";
  if (!/[?&]role=camera/.test(location.search)) window.__rcShow("vLive");
}
$("btnCam").addEventListener("click", begin);
$("btnCamStart").addEventListener("click", begin);
// Opened from a "camera" QR code: wait for one tap so the browser can ask for camera permission.
window.__rcCamReady = () => { $("btnCamStart").hidden = false; $("camMsg").textContent = "Tap Start camera, then allow camera access."; };
$("btnCamStop").addEventListener("click", end);
$("btnCamFlip").addEventListener("click", () => { facing = facing === "environment" ? "user" : "environment"; if (on) begin(); });
document.addEventListener("visibilitychange", () => { if (on && document.visibilityState === "visible" && !lock && navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {}); });
})();
