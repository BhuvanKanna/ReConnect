// Leg exercises played with the camera only, like Cup to Mouth: no phone. This one table says what the camera
// measures for each, the target at each level (real degrees) and how the angle drives the game. js/camtrack.js
// reads `body` (through RC.CamLegs), and the exercise's entry gets `camera: true`, which hides the phone parts.
//   read   the angle: "hip" = hip flexion (sitting about 90), "hipOpen" = 180 - that (lying bridge, straight = 180),
//          "knee" = knee bend (straight = 0), "kneeOpen" = knee angle (straight = 180), "spread" = angle between thighs
//   drive  "reach" (bend to the target and hold), "hold" (stay in a band), "march", "stand", "pedal", "kick"
// Ankle exercises are not here: a webcam sees the foot too coarsely to measure the ankle.
(() => {
"use strict";
const RC = window.RC;
const SIDE = "Put the camera to your side, far enough back to see you from shoulder to foot. Your exercising leg is the one nearest the camera.";
const FRONT = "Face the camera. Sit far enough back that it sees you from shoulder to foot.";
const HIP = { 1: 108, 2: 113, 3: 118 };
const LEGS = {
  kneeext: { read: "kneeOpen", drive: "reach", zero: 90, rest: 115, deg: { 1: 135, 2: 150, 3: 162 }, name: "Knee", label: "knee angle", mount: SIDE },
  minisquat: { read: "knee", drive: "reach", zero: 0, rest: 18, deg: { 1: 30, 2: 40, 3: 50 }, name: "Knee", label: "knee bend", mount: SIDE },
  bridge: { read: "hipOpen", drive: "reach", zero: 115, rest: 142, deg: { 1: 152, 2: 160, 3: 168 }, name: "Hip", label: "hip angle", mount: "Put the camera to your side, level with the bed, so it sees you from shoulder to foot." },
  kneeout: { read: "spread", drive: "reach", plane: "3d", zero: 10, rest: 25, deg: { 1: 35, 2: 42, 3: 50 }, name: "Knees", label: "opening", mount: FRONT },
  sidelegs: { read: "spread", drive: "reach", plane: "2d", zero: 0, rest: 15, deg: { 1: 22, 2: 28, 3: 35 }, name: "Legs", label: "leg lift", mount: "Lie facing the camera, so it sees you from shoulder to foot." },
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
function driver(m) {
  let until = -1, up = { l: false, r: false }, stood = null, lastT = null, lastV = null, kick = 0, hist = [];
  return (v, l, r, t, S) => {
    const amp = S.amp || 30, deg = m.deg ? S.deg || m.deg[S.level] || m.deg[2] : 0, fresh = lastT == null || t > lastT;
    const spike = () => { until = t + 0.2; };
    if (m.drive === "reach") return { body: v };
    if (m.drive === "hold") return { pitch: Math.min(1.25 * amp, ((v - m.zero) / (deg - m.zero)) * 0.55 * amp) }; // target = just inside the band
    if (m.drive === "march") {
      for (const [k, x] of [["l", l], ["r", r]]) { if (x == null) continue; if (!up[k] && x >= deg) { up[k] = true; spike(); } else if (up[k] && x < m.rest) up[k] = false; }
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
