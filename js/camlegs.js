// Leg exercises played with the camera only, like Cup to Mouth: no phone. This one table says what the camera
// measures for each, the target at each level (real degrees) and how the angle drives the game. js/camtrack.js
// reads `body` (through RC.CamLegs), and the exercise's entry gets `camera: true`, which hides the phone parts.
//   read   the angle: "hip" = hip flexion (sitting about 90), "hipOpen" = 180 - that (lying bridge, straight = 180),
//          "knee" = knee bend (straight = 0), "kneeOpen" = knee angle (straight = 180), "spread" = angle between thighs
//   drive  "reach" (bend to the target and hold), "hold" (stay in a band), "march", "stand", "pedal", "kick"
//   plane  "2d" = measured in the picture, "3d" = the model's 3D estimate; left out = picked from how the patient faces
//   form   form checks said out loud (js/cammeasure.js FORM), as for the arm exercises in js/cammoves.js
// Ankle exercises are in js/cammoves.js. The degree targets for the exercises added in Dec 2026 (Straight Leg Raise,
// Heel Slides, Standing Knee Curl, Clamshells) are first guesses, to be tuned with Spero Rehab's therapists.
(() => {
"use strict";
const RC = window.RC;
const SIDE = "Put the camera to your side, far enough back to see you from shoulder to foot. Your exercising leg is the one nearest the camera.";
const FRONT = "Face the camera. Sit far enough back that it sees you from shoulder to foot.";
const HIP = { 1: 108, 2: 113, 3: 118 };
const LYING_SIDE = "Lie on your back on a bed or mat. Put the camera to your side, level with the bed and far enough back to see you from shoulder to foot. Your exercising leg is the one nearest the camera.";
const STAND_SIDE = "Stand side-on to the camera, holding a counter or a sturdy chair with your other hand, far enough back that it sees you from shoulder to foot. Your exercising leg is the one nearest the camera.";
const ON_SIDE = "Lie on your side facing the camera, your exercising leg on top. Put the camera at the height of the bed, far enough back to see you from shoulder to foot.";
const LEGS = {
  kneeext: { read: "kneeOpen", drive: "reach", zero: 90, rest: 115, deg: { 1: 135, 2: 150, 3: 162 }, name: "Knee", label: "knee angle", mount: SIDE },
  minisquat: { read: "knee", drive: "reach", zero: 0, rest: 18, deg: { 1: 30, 2: 40, 3: 50 }, name: "Knee", label: "knee bend", mount: SIDE },
  bridge: { read: "hipOpen", drive: "reach", zero: 115, rest: 142, deg: { 1: 152, 2: 160, 3: 168 }, name: "Hip", label: "hip angle", mount: "Put the camera to your side, level with the bed, so it sees you from shoulder to foot." },
  kneeout: { read: "spread", drive: "reach", plane: "3d", zero: 10, rest: 25, deg: { 1: 35, 2: 42, 3: 50 }, name: "Knees", label: "opening", form: ["lean"], mount: FRONT },
  sidelegs: { read: "spread", drive: "reach", plane: "2d", zero: 0, rest: 15, deg: { 1: 22, 2: 28, 3: 35 }, name: "Legs", label: "leg lift", form: ["roll"], mount: "Lie on your side facing the camera, your exercising leg on top, so it sees you from shoulder to foot." },
  // Dec 2026, from Spero Rehab's list and the usual home programme after stroke
  clamshell: { read: "spread", drive: "reach", plane: "3d", zero: 5, rest: 14, deg: { 1: 25, 2: 32, 3: 40 }, name: "Knees", label: "knee opening", form: ["roll", "feet"], mount: ON_SIDE },
  slr: { read: "hip", drive: "reach", plane: "2d", zero: 0, rest: 8, deg: { 1: 20, 2: 30, 3: 45 }, name: "Hip", label: "leg lift", form: ["knee"], mount: LYING_SIDE },
  heelslide: { read: "knee", drive: "reach", plane: "2d", zero: 0, rest: 25, deg: { 1: 60, 2: 80, 3: 100 }, name: "Knee", label: "knee bend", mount: LYING_SIDE },
  kneecurl: { read: "knee", drive: "reach", plane: "2d", zero: 0, rest: 20, deg: { 1: 45, 2: 60, 3: 80 }, name: "Knee", label: "knee bend", form: ["thigh", "standlean"], mount: STAND_SIDE },
  kneelift: { read: "hip", drive: "hold", zero: 92, deg: HIP, name: "Hip", label: "hip bend", mount: SIDE },
  march: { read: "hip", drive: "march", rest: 101, deg: HIP, name: "Hip", label: "hip bend", mount: "Turn partly sideways, far enough back that the camera sees both legs, from shoulder to foot." },
  sit2stand: { read: "knee", drive: "stand", name: "Knee", label: "knee bend", mount: SIDE },
  cycling: { read: "knee", drive: "pedal", name: "Knee", label: "knee bend", mount: SIDE },
  penalty: { read: "kneeOpen", drive: "kick", name: "Knee", label: "knee angle", mount: SIDE },
};
for (const [id, m] of Object.entries(LEGS)) {
  const d = RC.exercise(id); if (!d) continue;
  Object.assign(d, { camera: true, mount: m.mount, levelDeg: m.deg || null, camName: m.name, camLabel: m.label });
  if (m.drive === "reach") d.body = { key: "body", zero: m.zero, rest: m.rest, target: (S) => S.deg || m.deg[S.level] || m.deg[2] };
}

// Turns the measured angles into what each game listens to. One per session; call it once per game frame.
// l, r: the angle for each leg (null = hidden), v: the chosen leg's angle, t: seconds, S: the game's settings.
// Seated hip exercises (Knee Lift Hold, Seated March): the tables' hip angles assume sitting upright, about 92. Someone
// who sits back in the chair reads 100 or more with the foot on the floor, so the march never saw a knee come down
// and the hold never saw a rest. So the sitting angle is the patient's own (Dec 30 2026): the lowest steady reading
// so far (the middle of the last five), kept between 85 and 105, and the lift is measured from there.
const SIT = 92;
function sitting() {
  const q = { l: [], r: [] }, low = { l: null, r: null }, last = { l: null, r: null };
  return (k, x) => {
    if (x == null || x === last[k]) return low[k] == null ? SIT : low[k]; // the same camera reading again: nothing new
    last[k] = x;
    const a = q[k]; a.push(x); if (a.length > 5) a.shift();
    if (a.length >= 5) { const mid = a.slice().sort((p, q2) => p - q2)[2]; low[k] = Math.max(85, Math.min(105, low[k] == null ? mid : Math.min(low[k], mid))); }
    return low[k] == null ? SIT : low[k];
  };
}
function driver(m) {
  let until = -1, up = { l: false, r: false }, stood = null, lastT = null, lastV = null, kick = 0, hist = [];
  const sit = sitting();
  return (v, l, r, t, S) => {
    const amp = S.amp || 30, deg = m.deg ? S.deg || m.deg[S.level] || m.deg[2] : 0, fresh = lastT == null || t > lastT;
    const spike = () => { until = t + 0.2; };
    if (m.drive === "reach") return { body: v };
    if (m.drive === "hold") { // target = just inside the band
      const shift = sit(S.side === "left" ? "l" : "r", v) - m.zero;
      return { pitch: Math.min(1.25 * amp, ((v - m.zero - shift) / (deg - m.zero)) * 0.55 * amp) };
    }
    if (m.drive === "march") {
      for (const [k, x] of [["l", l], ["r", r]]) {
        if (x == null) continue;
        const shift = sit(k, x) - SIT;
        if (!up[k] && x >= deg + shift) { up[k] = true; spike(); } else if (up[k] && x < m.rest + shift) up[k] = false;
      }
      return { acc: t < until ? 10 : 0 };
    }
    if (m.drive === "stand") { // stand, then sit: the first movement counted is always standing up from sitting
      if (v > 65) { if (stood === true) spike(); stood = false; } else if (v < 35 && stood === false) { stood = true; spike(); }
      return { acc: t < until ? 10 : 0 };
    }
    if (m.drive === "pedal") { // where the knee is between its own highest and lowest bend of the last 3 seconds
      if (fresh) { lastT = t; hist.push([t, v]); while (t - hist[0][0] > 3) hist.shift(); }
      const xs = hist.map((h) => h[1]), lo = Math.min(...xs), hi = Math.max(...xs);
      return { pitch: hi - lo > 12 ? ((v - (lo + hi) / 2) / ((hi - lo) / 2)) * amp * 0.5 : 0 };
    }
    if (fresh) { if (lastT != null && t - lastT < 0.5) kick = Math.max(0, (v - lastV) / (t - lastT)) / 40; lastT = t; lastV = v; } // kick: how fast the knee straightens
    return { acc: kick };
  };
}
RC.CamLegs = { LEGS, driver };
})();
