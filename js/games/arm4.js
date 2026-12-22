// Arm & shoulder, part 4: shoulder-blade and shoulder exercises a neuro occupational therapist uses after a stroke.
// Scaption is played with the camera like Side Raise (js/cammoves.js). Shrugs and shoulder-blade squeezes are measured
// by the camera against a clear target and a clear resting zone: one repetition is into the target, a hold, and all the
// way back, so a wobble can't count twice. Reach punches are counted by the camera. Done is the backup for all three.
(() => {
"use strict";
const RC = window.RC;
const { Reach, Guided, defineArt } = RC.kit;
const { clamp, lerp, TAU, T, alpha, rr, txt } = RC;
const in3D = (G, id) => (RC.Play3D ? RC.Play3D.wrap(G, id) : G);
const REPS = { params: { reps: [10, 15, 20], level: [1, 2, 3], durationS: null }, defaults: { reps: 10, level: 1, durationS: null } };
const CAM_CUE = "The camera counts each one. You can also press Done.";

// Scaption: the arm rises in the scapular plane, about halfway between straight ahead and straight out to the
// side, thumb up. The camera measures the shoulder raise in any direction, the same way as for Side Raise.
function Scaption(S) {
  return Reach(S, {
    signal: (a) => Math.abs(a.roll), target: (S) => S.amp, rest: (S) => S.amp * 0.35, hold: 1, label: "Arm raise",
    title: "Lift your arm up, thumb pointing up", restTitle: "Arm down by your side",
    draw: RC.moves.scene.rise("👍", "Raise line"),
  });
}

// ---- Shoulder Shrugs: only the side being trained is measured (js/cammeasure.js, shrugOf)
function Shrugs(S) {
  const left = S.side === "left", side = left ? "left" : "right", hold = { 1: 0.5, 2: 1, 3: 2 }[S.level] || 1;
  return Reach(S, {
    signal: (a) => a.pitch, target: (S) => S.amp, rest: (S) => S.amp * 0.4, hold, unit: "", gauge: false, done: true,
    title: `Lift your ${side} shoulder to your ear`, cue: "Up to the green line.", restTitle: "Let your shoulder drop", restText: "All the way down, then lift again.",
    draw: (g, W, H, o) => {
      // a person facing you, like a mirror: the patient's right is on the right
      const u = clamp(o.val / Math.max(1, o.target), -0.1, 1.25), k = Math.min(W / 1000, (H - 190) / 430), cx = W * 0.5, cy = H * 0.5 + 58 * k, dir = left ? -1 : 1;
      const lift = u * 46 * k, shY = cy - 10 * k, X = 104 * k;
      const good = o.state === "move" && u >= 0.9;
      g.lineCap = "round"; g.lineJoin = "round";
      // the zone the shoulder has to reach, and the resting line
      const zx = cx + dir * X, line = (y, col, dash, label) => { g.strokeStyle = col; g.lineWidth = 4 * k; g.setLineDash(dash); g.beginPath(); g.moveTo(zx - 60 * k, y); g.lineTo(zx + 60 * k, y); g.stroke(); g.setLineDash([]); txt(g, label, zx + dir * 70 * k, y, 16, T.ink, { font: T.body, weight: 700, align: left ? "right" : "left" }); };
      // body
      g.fillStyle = "#3f7f86"; g.beginPath();
      const L = { x: cx - X, y: shY - (left ? lift : 0) }, R = { x: cx + X, y: shY - (left ? 0 : lift) };
      g.moveTo(cx - 26 * k, cy - 52 * k); g.quadraticCurveTo(cx - 60 * k, L.y - 34 * k, L.x, L.y - 20 * k); g.quadraticCurveTo(L.x - 26 * k, L.y - 8 * k, L.x - 22 * k, L.y + 30 * k);
      g.lineTo(cx - 92 * k, cy + 200 * k); g.lineTo(cx + 92 * k, cy + 200 * k); g.lineTo(R.x + 22 * k, R.y + 30 * k); g.quadraticCurveTo(R.x + 26 * k, R.y - 8 * k, R.x, R.y - 20 * k); g.quadraticCurveTo(cx + 60 * k, R.y - 34 * k, cx + 26 * k, cy - 52 * k); g.closePath(); g.fill();
      // arms, the trained one in colour
      [[L, -1], [R, 1]].forEach(([p, s]) => { const on = s === dir; g.strokeStyle = on ? (good ? T.go : T.accent) : "#356d74"; g.lineWidth = 44 * k; g.beginPath(); g.moveTo(p.x, p.y + 6 * k); g.lineTo(p.x + s * 14 * k, p.y + 150 * k); g.stroke(); g.strokeStyle = "#eec09a"; g.lineWidth = 30 * k; g.beginPath(); g.moveTo(p.x + s * 15 * k, p.y + 176 * k); g.lineTo(p.x + s * 16 * k, p.y + 192 * k); g.stroke(); });
      // neck and head
      g.strokeStyle = "#e2ac84"; g.lineWidth = 46 * k; g.beginPath(); g.moveTo(cx, cy - 86 * k); g.lineTo(cx, cy - 46 * k); g.stroke();
      const hy = cy - 142 * k; g.fillStyle = "#6b4a32"; g.beginPath(); g.ellipse(cx, hy - 10 * k, 60 * k, 64 * k, 0, 0, TAU); g.fill();
      g.fillStyle = "#e8b48c"; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 55 * k, hy + 8 * k, 10 * k, 15 * k, 0, 0, TAU); g.fill(); }
      g.fillStyle = "#f2c6a0"; g.beginPath(); g.ellipse(cx, hy + 8 * k, 52 * k, 60 * k, 0, 0, TAU); g.fill();
      g.fillStyle = "#6b4a32"; g.beginPath(); g.ellipse(cx, hy - 36 * k, 50 * k, 24 * k, 0, Math.PI, TAU); g.fill();
      g.fillStyle = "#2b2b2b"; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 19 * k, hy + 4 * k, 5 * k, 0, TAU); g.fill(); }
      g.strokeStyle = "#a8583e"; g.lineWidth = 4 * k; g.beginPath(); g.arc(cx, hy + 22 * k, 16 * k, 0.25, Math.PI - 0.25); g.stroke();
      line(shY - 22 * k - 46 * k * 0.9, good ? T.go : alpha(T.go, 0.9), [], "Lift to here"); line(shY - 22 * k, alpha(T.ink, 0.4), [8, 7], "Rest");
      if (o.prog > 0) { g.strokeStyle = T.go; g.lineWidth = 9 * k; g.beginPath(); g.arc(zx, shY - lift + 6 * k, 38 * k, -Math.PI / 2, -Math.PI / 2 + TAU * o.prog); g.stroke(); }
      txt(g, `Only your ${side} shoulder counts`, cx, cy + 226 * k, 18, T.ink, { font: T.body, weight: 700 }); g.lineCap = "butt"; g.lineJoin = "miter";
    },
  });
}

// ---- Shoulder Blade Squeeze: fists together in front (elbows forward) or split apart beside the body (elbows back)
function BladeSqueeze(S) {
  const hold = { 1: 1, 2: 2, 3: 3 }[S.level] || 1;
  return Reach(S, {
    signal: (a) => a.pitch, target: (S) => S.amp, rest: () => 25, hold, unit: "%", gauge: false, done: true,
    title: "Pull your elbows back. Split your fists apart", cue: "Squeeze your shoulder blades together.", restTitle: "Fists together in front", restText: "Touch your fists together to start the next one.",
    draw: (g, W, H, o) => {
      // seen from above, the screen at the top: the forearms point forward and the fists slide from the middle to the sides
      const u = clamp(o.val / 100, 0, 1.15), k = Math.min(W / 900, (H - 150) / 400), cx = W * 0.4, cy = H * 0.5 + 84 * k, good = o.state === "move" && o.val >= o.target * 0.9;
      const back = o.state === "move", X = (v) => lerp(20, 176, v) * k, fy = (v) => cy - lerp(168, 74, v) * k;
      g.lineCap = "round"; g.lineJoin = "round";
      // the two zones: front (start and finish) and back (hold here)
      const front = [cx - 62 * k, cy - 208 * k, 124 * k, 84 * k];
      rr(g, ...front, 26 * k); g.fillStyle = alpha(back ? T.ink : T.accent, back ? 0.06 : 0.28); g.fill(); g.strokeStyle = back ? alpha(T.ink, 0.25) : T.accent; g.lineWidth = 3; g.stroke();
      txt(g, "1  Together", cx, cy - 226 * k, 17, T.ink, { font: T.body, weight: 700 });
      const zu = clamp((o.target * 0.9) / 100, 0, 1); // the inside edge of the target zones
      for (const s of [-1, 1]) {
        const x0 = X(zu) - 22 * k, w = 100 * k; rr(g, s < 0 ? cx - x0 - w : cx + x0, cy - 134 * k, w, 122 * k, 26 * k);
        g.fillStyle = alpha(T.go, back ? (good ? 0.45 : 0.25) : 0.08); g.fill(); g.strokeStyle = alpha(T.go, back ? 1 : 0.35); g.lineWidth = 3; g.stroke();
      }
      txt(g, "2  Split apart", cx + X(1) + 20 * k, cy - 152 * k, 17, T.ink, { font: T.body, weight: 700 });
      // shoulders and blades
      g.fillStyle = "#3f7f86"; g.beginPath(); g.ellipse(cx, cy + 22 * k, 132 * k, 52 * k, 0, 0, TAU); g.fill();
      const gap = lerp(46, 15, clamp(u, 0, 1)) * k; g.fillStyle = good ? T.go : "#8fc3c6";
      for (const s of [-1, 1]) { g.save(); g.translate(cx + s * gap, cy + 44 * k); g.scale(s, 1); g.beginPath(); g.moveTo(0, -14 * k); g.lineTo(34 * k, -20 * k); g.lineTo(10 * k, 24 * k); g.closePath(); g.fill(); g.restore(); }
      // arms: shoulder, elbow (moving back) and fist
      for (const s of [-1, 1]) {
        const sh = [cx + s * 112 * k, cy + 14 * k], el = [cx + s * lerp(122, 160, u) * k, cy + lerp(-62, 60, u) * k], f = [cx + s * X(u), fy(u)];
        g.strokeStyle = "#356d74"; g.lineWidth = 38 * k; g.beginPath(); g.moveTo(...sh); g.lineTo(...el); g.stroke();
        g.strokeStyle = "#eec09a"; g.lineWidth = 27 * k; g.beginPath(); g.moveTo(...el); g.lineTo(...f); g.stroke();
        g.fillStyle = good ? T.go : T.accent; g.beginPath(); g.arc(f[0], f[1], 21 * k, 0, TAU); g.fill();
        if (o.prog > 0) { g.strokeStyle = T.go; g.lineWidth = 8 * k; g.beginPath(); g.arc(f[0], f[1], 32 * k, -Math.PI / 2, -Math.PI / 2 + TAU * o.prog); g.stroke(); }
      }
      g.fillStyle = "#6b4a32"; g.beginPath(); g.arc(cx, cy + 8 * k, 46 * k, 0, TAU); g.fill(); g.fillStyle = "#f2c6a0"; g.beginPath(); g.arc(cx, cy - 36 * k, 9 * k, 0, TAU); g.fill();
      txt(g, "You, seen from above", cx, cy + 98 * k, 15, T.muted, { font: T.body, weight: 500 }); g.lineCap = "butt"; g.lineJoin = "miter";
    },
  });
}

[
  { id: "scaption", name: "Thumbs-Up Raise", movement: "Shoulder scaption · scapular plane", control: "tilt", pose: "handleHang",
    mount: "Let your arm hang straight down at your side, thumb pointing forward. Keep your elbow straight.",
    desc: "Lift your arm up at an angle, halfway between the front and the side, with your thumb up. Hold, then lower.",
    source: "Scapular-plane elevation (scaption), a standard shoulder exercise in stroke and shoulder rehab.",
    make: (S) => in3D(Scaption(S), "scaption") },
  Object.assign({ id: "shrugs", name: "Shoulder Shrugs", movement: "Scapular elevation and depression", control: "guided", pad: "done", mount: "",
    desc: "Lift your shoulder up toward your ear, hold, then let it drop and relax. Only the side being trained counts.",
    source: "Shoulder shrugs (scapular elevation and depression) from post-stroke shoulder programs.",
    make: Shrugs }, REPS),
  Object.assign({ id: "bladesqueeze", name: "Shoulder Blade Squeeze", movement: "Scapular retraction", control: "guided", pad: "done", mount: "",
    desc: "Start with your fists together in front of you. Pull your elbows back so your fists split apart beside you, squeeze, then bring them together again.",
    source: "Scapular retraction (shoulder blade squeezes) from post-stroke shoulder programs.",
    make: BladeSqueeze }, REPS),
  Object.assign({ id: "scappunch", name: "Reach Punches", movement: "Scapular protraction · serratus anterior", control: "guided", pad: "done", mount: "",
    desc: "Hold your arm straight out in front. Push your fist a little further forward from your shoulder blade, then let it come back.",
    source: "Serratus anterior punches (scapular protraction) from post-stroke shoulder programs.",
    make: (S) => Guided(S, { steps: ["Arm straight out in front", "Push your fist forward", "Let it come back"], accel: true, meter: "Fist forward", cue: S.camera ? CAM_CUE : null }) }, REPS),
].forEach((d) => RC.register(Object.assign({ section: "arm" }, d)));

// Library icons (the setup sheet's "Move like this" pictures are in js/moveart.js).
const body = '<circle cx="60" cy="14" r="8" fill="var(--a-mute)" opacity=".35"/><rect x="46" y="26" width="28" height="30" rx="9" fill="var(--a-mute)" opacity=".35"/>';
defineArt("scaption", '<circle cx="48" cy="18" r="7" fill="var(--a-mute)" opacity=".35"/><rect x="40" y="27" width="16" height="30" rx="7" fill="var(--a-mute)" opacity=".35"/><path d="M56 31 L84 8" stroke="var(--a-hi)" stroke-width="7" stroke-linecap="round"/><path d="M56 31 L96 20" stroke="var(--a-hi)" stroke-width="2" stroke-dasharray="4 4"/><circle cx="86" cy="6" r="3" fill="var(--a-go)"/>');
defineArt("shrugs", body + '<path d="M40 28 V18 M80 28 V18" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/><path d="M36 22 L40 16 L44 22 M76 22 L80 16 L84 22" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/>');
defineArt("bladesqueeze", body + '<path d="M30 40 H44 M90 40 H76" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/><path d="M39 35 L45 40 L39 45 M81 35 L75 40 L81 45" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/>');
defineArt("scappunch", '<circle cx="30" cy="18" r="7" fill="var(--a-mute)" opacity=".35"/><rect x="22" y="27" width="16" height="30" rx="7" fill="var(--a-mute)" opacity=".35"/><path d="M38 32 H78" stroke="var(--a-hi)" stroke-width="7" stroke-linecap="round"/><circle cx="84" cy="32" r="7" fill="var(--a-hi)"/><path d="M94 32 H104 M100 27 L105 32 L100 37" fill="none" stroke="var(--a-go)" stroke-width="2.5" stroke-linecap="round"/>');
})();
