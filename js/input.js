(() => {
"use strict";
const RC = window.RC;
const { $, clamp, Game } = RC;
// ---------------------------------------------------------------- input
// Phone: tilt (b = pitch, g = roll), compass heading (a = yaw) and acceleration magnitude (mag;
// `lin` says whether gravity is already removed). The phone is not used for now: there is no second device.
// q is the smoothed phone rotation; frame is the calibrated resting pose (see orient.js).
const Input = {
  phone: false, raw: { b: 0, g: 0, a: 0, mag: 0, lin: true }, q: [1, 0, 0, 0], frame: null, lastAt: 0,
  mouse: { p: 0, r: 0, acc: 0 }, mf: { p: 0, r: 0 }, mode: "mouse",
};
const Orient = RC.Orient;
const rawQuat = () => Orient.quat(Input.raw.a, Input.raw.b, Input.raw.g);
// Before calibration, angles are measured from the phone lying flat.
const restFrame = () => Input.frame || Orient.frame(Orient.quat(Input.raw.a, 0, 0), null, true);
// Pitch and roll are absolute (measured against gravity); only the hold (flat, upright, on edge) is taken
// from the phone's current position. No "center" to set.
function setRest(flip) { Input.frame = Orient.frame(Input.q, flip, true); }
function wrap180(d) { return ((d + 540) % 360) - 180; }
function angles() {
  if (Input.mode === "phone") {
    const acc = Input.raw.lin ? Input.raw.mag : Math.abs(Input.raw.mag - 9.81);
    return Object.assign(Orient.angles(Input.q, restFrame()), { acc, demo: false });
  }
  // No phone: motion exercises get their angles from the camera (js/camtrack.js), which the engine lays on top.
  return { pitch: 0, roll: 0, yaw: 0, acc: 0, demo: true };
}
function smoothInput(dt) {
  const k = 1 - Math.exp(-dt * 14);
  if (Input.phone) Input.q = Orient.nlerp(Input.q, rawQuat(), k);
  Input.mf.p += (Input.mouse.p - Input.mf.p) * k;
  Input.mf.r += (Input.mouse.r - Input.mf.r) * k;
}

const stageWrap = $("stageWrap");
const playing = () => Game.state === "play" && Game.inst;
// Taps and clicks on the stage go to the exercises played on the screen (cards, keys, drawing), in stage
// pixels. They never stand in for a body movement: motion exercises are played with the camera.
function routePointer(type, e) {
  const r = stageWrap.getBoundingClientRect();
  if (playing() && Game.inst.pointer && e.target.closest("#stage")) {
    Game.inst.pointer({ type, x: e.clientX - r.left, y: e.clientY - r.top });
    if (type === "down") Game.padAck = true;
  }
}
stageWrap.addEventListener("pointermove", (e) => routePointer("move", e));
stageWrap.addEventListener("pointerdown", (e) => routePointer("down", e));
window.addEventListener("pointerup", (e) => routePointer("up", e));

window.addEventListener("keydown", (e) => {
  if ($("vPlay").hidden) return;
  if (playing() && Game.inst.key && !e.repeat && (e.key === " " || e.key === "Enter" || /^[0-9]$/.test(e.key) || (Game.inst.typing && !e.ctrlKey && !e.metaKey && !e.altKey && /^[a-z;]$/i.test(e.key)))) {
    Game.inst.key(e.key); e.preventDefault(); return;
  }
});
Object.assign(RC, { Input, angles, smoothInput, wrap180, setRest });
})();
