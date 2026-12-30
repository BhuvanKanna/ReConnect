// Eye movement exercises (oculomotor training) in the Visual scanning section: Quick Looks (saccades) and
// Follow the Dot (smooth pursuit). Both work without a camera: a letter to read or a green flash to catch keeps
// the patient's eyes on the job and gives a score. With the camera on, js/eyetrack.js follows the eyes after a
// short calibration, and the results add eye measurements (how fast the eyes jump, how closely they follow).
// Video stays on this computer; only the summary numbers are saved with the session (entry.eye).
(() => {
"use strict";
const RC = window.RC;
const { clamp, TAU, T, alpha, txt, rr, fmtTime } = RC;
const { base, bg, dots, rand, pick, shuffle, inRect, defineArt } = RC.kit;
const M = RC.EyeMath;
const now = () => performance.now() / 1000;
const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const ms = (x) => (x == null ? "–" : `${Math.round(x * 1000)} ms`);
// Where things may be drawn: below the banner at the top, above the bottom edge.
const area = (W, H) => ({ x: 40, y: 150, w: W - 80, h: Math.max(120, H - 200) });

// ---------------------------------------------------------------- camera, calibration and the eye stream
// One per exercise run. Phases: ask -> starting -> facecheck -> calib -> ready -> on; or off (no camera).
// The game asks it `blocking()` (show its screen instead of the exercise) and `paused()` (wait: face lost).
const REASON = {
  insecure: "This browser can't use the camera here.",
  denied: "The camera wasn't allowed.",
  nocamera: "No camera was found.",
  busy: "Another app is using the camera.",
  model: "The eye tracker couldn't start on this device.",
  phone: "Eye tracking needs a bigger screen.",
  choice: "You chose to play without the camera.",
  lost: "The camera lost sight of your eyes.",
  calib: "Calibration didn't work this time.",
};
const DOTS = [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95], [0.5, 0.05], [0.95, 0.5], [0.5, 0.95], [0.05, 0.5]];
function EyeSession() {
  const ET = RC.EyeTrack;
  const s = { phase: "ask", reason: null, error: null, quality: null, lostS: 0, _faceT: 0, _btns: [], _t: 0, tries: 0 };
  let samples = [], dotI = 0, dotT = 0, dotTries = 0, opens = [], unsub = null, lostRun = 0, W = 800, H = 500;
  const dotXY = (i) => { const A = area(W, H), [fx, fy] = DOTS[i]; return { x: A.x + fx * A.w, y: A.y + fy * A.h }; };
  function off(reason) {
    s.phase = "off"; s.reason = reason; s._t = 0;
    if (unsub) { unsub(); unsub = null; }
    if (ET) ET.stop();
  }
  async function useCamera() {
    if (!ET || !ET.supported()) return off("insecure");
    s.phase = "starting";
    if (RC.CamTrack && RC.CamTrack.active()) RC.CamTrack.disable(); // one camera at a time: the body tracker steps aside
    try { await ET.start(); } catch (e) { return off(e.code || "model"); }
    if (s.phase !== "starting") { ET.stop(); return; } // the exercise ended while the camera started
    s.phase = "facecheck"; s._faceT = 0;
    unsub = ET.onSample(onSample);
  }
  function onSample(e) {
    if (s.phase !== "calib" || !e.face || e.blink || dotT < 0.55) return;
    const d = dotXY(dotI);
    samples.push({ f: e.f, x: d.x / W, y: d.y / H, dot: dotI }); opens.push(e.open);
  }
  function startCalib() { s.phase = "calib"; samples = []; opens = []; dotI = 0; dotT = 0; dotTries = 0; s.tries++; }
  function finishCalib() {
    const c = M.calibrate(samples, W / H);
    if (!c || c.error > 0.2) { if (s.tries < 2) { s.phase = "retry"; s._t = 0; return; } if (!c) return off("calib"); }
    s.error = c.error; s.quality = c.error < 0.08 ? "good" : c.error < 0.14 ? "fair" : "rough";
    ET.setMap(c.map, M.median(opens));
    s.phase = "ready"; s._t = 0;
  }
  s.choose = (cam) => (cam ? useCamera() : off("choice"));
  s.on = () => s.phase === "on";
  const SETUP = new Set(["ask", "starting", "facecheck", "calib", "retry", "ready"]);
  s.blocking = () => SETUP.has(s.phase) || (s.phase === "off" && s._t < 2.5 && s.reason !== "choice");
  // During the exercise: wait while the camera can't see the face; after 8 seconds in a row, carry on without it.
  s.paused = () => s.phase === "on" && lostRun > 0.6;
  s.update = function (dt, w, h) {
    W = w; H = h; s._t += dt;
    if (s.phase === "facecheck") {
      s._faceT = ET.seesFace() ? s._faceT + dt : 0;
      if (s._faceT > 1.2) startCalib();
    } else if (s.phase === "calib") {
      dotT += dt;
      if (dotT >= 1.5) {
        const got = samples.filter((p) => p.dot === dotI).length;
        if (got < 5 && dotTries < 2) { dotTries++; dotT = 0; return; } // missed this dot (blink, face lost): show it again
        dotTries = 0; dotT = 0; dotI++;
        if (dotI >= DOTS.length) finishCalib();
      }
    } else if (s.phase === "retry" && s._t > 1.8) startCalib();
    else if (s.phase === "ready" && s._t > 2.2) s.phase = "on";
    else if (s.phase === "on") {
      if (ET.seesFace()) lostRun = 0; else { lostRun += dt; s.lostS += dt; if (lostRun > 8) off("lost"); }
    }
  };
  s.pointer = function (e) {
    if (e.type !== "down" || s.phase !== "ask") return;
    const b = s._btns.find((r) => inRect(e.x, e.y, r));
    if (b) s.choose(b.cam);
  };
  s.key = function (k) { if (s.phase === "ask" && (k === "1" || k === "Enter" || k === " ")) s.choose(true); else if (s.phase === "ask" && k === "2") s.choose(false); };
  s.status = function () {
    switch (s.phase) {
      case "ask": return { title: "Use the camera to follow your eyes?", text: `Optional. Video stays on ${(RC.device && RC.device.here) || "this computer"}.` };
      case "starting": return { title: "Starting the camera", text: RC.device && RC.device.app ? "Allow the camera if ReConnect asks." : "Allow the camera if your browser asks." };
      case "facecheck": return { title: "Face the screen", text: "Sit so your whole face is in the picture. Keep your head still." };
      case "calib": return { title: "Look at the dot", text: `Keep your head still and follow it with your eyes · ${dotI + 1} of ${DOTS.length}` };
      case "retry": return { title: "Let's try that once more", text: "Keep your head still. Only move your eyes.", tone: "warn" };
      case "ready": return { title: "Eye tracking is ready", text: { good: "It can follow your eyes well.", fair: "It can follow your eyes.", rough: "Tracking is rough, so the eye numbers are a guide only." }[s.quality], tone: "good" };
      case "off": return { title: "Playing without eye tracking", text: REASON[s.reason] || "", tone: "warn" };
      default: return s.paused() ? { title: "Look at the screen", text: "The camera can't see your eyes. Face the screen.", tone: "warn" } : null;
    }
  };
  function preview(g, x, y, w, h) {
    const v = ET && ET.video;
    rr(g, x - 3, y - 3, w + 6, h + 6, 10); g.fillStyle = alpha(T.ink, 0.12); g.fill();
    if (v && v.readyState >= 2) {
      g.save(); rr(g, x, y, w, h, 8); g.clip(); g.translate(x + w, y); g.scale(-1, 1); g.drawImage(v, 0, 0, w, h); g.restore();
      const f = ET.last && ET.last.face;
      if (f) { g.strokeStyle = T.go; g.lineWidth = 3; const fx = x + (1 - f.x) * w, fy = y + f.y * h, fr = f.w * w * 0.6; g.beginPath(); g.arc(fx, fy, fr, 0, TAU); g.stroke(); }
    }
  }
  s.draw = function (g, w, h, t) {
    W = w; H = h;
    bg(g, w, h, true);
    if (s.phase === "ask") {
      const cw = Math.min(560, w - 60), ch = 250, x = w / 2 - cw / 2, y = Math.max(150, h / 2 - ch / 2 + 30);
      rr(g, x, y, cw, ch, 18); g.fillStyle = T.surface; g.fill();
      txt(g, "Eye tracking (optional)", w / 2, y + 36, 22, T.ink);
      const lines = ["The camera can follow your eyes and measure how they move.", `Video stays on ${(RC.device && RC.device.here) || "this computer"}. Nothing is recorded.`, "You can also play without it."];
      lines.forEach((l, i) => txt(g, l, w / 2, y + 76 + i * 26, 15, T.muted, { font: T.body, weight: 500 }));
      const bw = Math.min(230, (cw - 60) / 2), by = y + ch - 74;
      s._btns = [{ x: w / 2 - bw - 10, y: by, w: bw, h: 52, cam: true, label: "1 · Use the camera", fill: T.accent, ink: T["accent-ink"] || "#fff" },
        { x: w / 2 + 10, y: by, w: bw, h: 52, cam: false, label: "2 · Play without it", fill: alpha(T.ink, 0.08), ink: T.ink }];
      for (const b of s._btns) { rr(g, b.x, b.y, b.w, b.h, 12); g.fillStyle = b.fill; g.fill(); txt(g, b.label, b.x + b.w / 2, b.y + b.h / 2, 16, b.ink, { font: T.body }); }
      return;
    }
    if (s.phase === "starting") { txt(g, "Starting the camera…", w / 2, h / 2 + 40, 22, T.muted); return; }
    if (s.phase === "facecheck" || s.phase === "retry") {
      const pw = Math.min(420, w - 80), ph = pw * 0.5625;
      preview(g, w / 2 - pw / 2, Math.max(150, h / 2 - ph / 2 + 20), pw, ph);
      if (s.phase === "facecheck") txt(g, s._faceT > 0 ? "Hold still…" : "Move so your face is in the picture", w / 2, Math.min(h - 24, h / 2 + ph / 2 + 50), 17, T.ink, { font: T.body });
      return;
    }
    if (s.phase === "calib") {
      const d = dotXY(dotI), k = clamp(dotT / 0.5, 0, 1), r = 26 - 16 * k;
      g.beginPath(); g.arc(d.x, d.y, r, 0, TAU); g.fillStyle = alpha(T.accent, 0.35); g.fill();
      g.beginPath(); g.arc(d.x, d.y, 6, 0, TAU); g.fillStyle = T.ink; g.fill();
      preview(g, 12, h - 78, 112, 63);
      return;
    }
    if (s.phase === "ready") {
      const p = ET.gaze();
      txt(g, "Look around the screen: the ring follows your eyes", w / 2, h / 2 + 40, 17, T.muted, { font: T.body, weight: 500 });
      if (p) { g.beginPath(); g.arc(p.x * w, p.y * h, 22, 0, TAU); g.strokeStyle = T.go; g.lineWidth = 4; g.stroke(); }
      return;
    }
    if (s.phase === "off") txt(g, REASON[s.reason] || "", w / 2, h / 2 + 30, 18, T.muted, { font: T.body });
  };
  // A small dot in the corner while the exercise runs: green when the eyes are seen.
  s.badge = function (g, w, h) {
    if (s.phase !== "on") return;
    const seen = ET.seesFace();
    g.beginPath(); g.arc(w - 26, h - 26, 8, 0, TAU); g.fillStyle = seen ? T.go : T.warn; g.fill();
    txt(g, seen ? "Eyes tracked" : "Can't see your eyes", w - 40, h - 26, 12, T.muted, { font: T.body, weight: 600, align: "right" });
  };
  s.summary = () => ({ tracked: s.error != null && s.reason == null, reason: s.reason, calError: s.error == null ? null : +s.error.toFixed(3), quality: s.quality, lostS: Math.round(s.lostS) });
  s.statsLine = () => (s.error != null && s.reason == null ? ["Eye tracking", `On · ${s.quality} calibration (±${Math.round(s.error * 100)}% of the screen)`]
    : s.error != null ? ["Eye tracking", `Stopped partway: ${REASON[s.reason] || ""}`] : ["Eye tracking", `Off: ${REASON[s.reason] || "not used"}`]);
  s.debug = () => ({ phase: s.phase, dot: s.phase === "calib" ? dotXY(dotI) : null, error: s.error });
  s.stop = () => { if (unsub) { unsub(); unsub = null; } if (s.phase !== "off") s.phase = "done"; if (ET) ET.stop(); };
  // A phone screen is too small for the eyes' movements to be measured: the exercise is played and scored by taps.
  if (RC.device && RC.device.phone) off("phone");
  return s;
}

// Shared wiring: the eye session runs first, then the exercise. Done or closed: the camera goes off.
function withEyes(G, eye) {
  const own = { update: G.update, draw: G.draw, pointer: G.pointer, key: G.key, status: G.status };
  let W = 800, H = 500;
  G.update = function (dt, a) {
    eye.update(dt, W, H);
    if (eye.blocking() || eye.paused()) return;
    own.update.call(G, dt, a);
    if (G.done) eye.stop();
  };
  G.draw = function (g, w, h, a, t) { W = w; H = h; if (eye.blocking()) return eye.draw(g, w, h, t); own.draw.call(G, g, w, h, a, t); eye.badge(g, w, h); };
  G.pointer = (e) => (eye.blocking() ? eye.pointer(e) : own.pointer && own.pointer(e));
  G.key = (k) => (eye.blocking() ? eye.key(k) : own.key && own.key(k));
  G.status = () => (eye.blocking() || eye.paused() ? eye.status() : own.status());
  G.dispose = () => eye.stop();
  G.eye = eye;
  return G;
}

// The field map from this patient's last Quick Looks session, if any (saved as entry.eye.field).
function lastField() {
  const db = RC.db; if (!db || !db.sessions || !db.activePatientId) return null;
  const mine = db.sessions(db.activePatientId()).filter((x) => x.id === "saccades" && x.eye && x.eye.field);
  return mine.length ? mine[mine.length - 1].eye.field : null;
}
// ---- Quick Looks: look from the centre to a dot that pops up, read its letter, pick it from three
const LETTERS = "EFHKLNPTUZ".split("");
function QuickLooks(S) {
  const trials = S.reps || 20, lvl = S.level || 2, G = base(S, trials), eye = EyeSession();
  const reachX = { 1: 0.22, 2: 0.32, 3: 0.42 }[lvl] || 0.32, showS = { 1: 1.5, 2: 1.0, 3: 0.7 }[lvl] || 1.0, size = { 1: 46, 2: 38, 3: 30 }[lvl] || 38;
  let phase = "fix", phaseT = rand(0.9, 1.6), tr = null, W = 800, H = 500, cards = [], fb = null;
  let right = 0, wrong = 0; const looks = [];
  const trace = []; let unsub = null;
  // Where the patient misses (js/eyemath.js fieldPick): every area once, then most targets go to the missed ones. The
  // last session's map, when there is one, starts the focus off.
  const reachY = { 1: 0.24, 2: 0.3, 3: 0.36 }[lvl] || 0.3, field = M.fieldNew(), order = shuffle(M.REGIONS.map((r) => r.id)), prior = lastField();
  const REG = Object.fromEntries(M.REGIONS.map((r) => [r.id, r]));
  function newTarget() {
    const reg = REG[M.fieldPick(field, G._reps, order, prior, Math.random)];
    const fx = 0.5 + reg.x * reachX * rand(0.8, 1.0), fy = 0.5 + reg.y * reachY * rand(0.85, 1.0);
    const letter = pick(LETTERS), opts = shuffle([letter].concat(shuffle(LETTERS.filter((l) => l !== letter)).slice(0, 2)));
    return { fx, fy, letter, opts, region: reg.id, dir: reg.x ? (reg.x > 0 ? "right" : "left") : reg.y > 0 ? "down" : "up", t0: null };
  }
  const toStage = (fx, fy) => { const A = area(W, H); return { x: A.x + fx * A.w, y: A.y + fy * A.h }; };
  // gaze trace in stage widths (x 0..1, y scaled by height / width), kept only around each target
  function onSample(e) {
    if (!eye.on() || e.blink) return;
    const p = RC.EyeTrack.raw(); if (!p) return;
    trace.push({ t: e.t, x: p.x, y: (p.y * H) / W });
    while (trace.length && e.t - trace[0].t > 4) trace.shift();
  }
  function judge() {
    if (!eye.on() || !tr || tr.t0 == null) return;
    const c = toStage(0.5, 0.5), p = toStage(tr.fx, tr.fy);
    const r = M.saccade(trace.slice(), tr.t0, { x: c.x / W, y: c.y / W }, { x: p.x / W, y: p.y / W });
    tr.look = r.result; looks.push(Object.assign({ dir: tr.dir }, r));
  }
  function answer(i) {
    if (phase !== "ask" || i < 0 || i >= 3) return;
    const ok = tr.opts[i] === tr.letter;
    if (ok) { right++; G.events.push("success"); } else { wrong++; G.events.push("error"); }
    // a miss: the wrong letter, or the camera saw no jump to the dot (or one the wrong way)
    const f = field[tr.region]; f.shown++; if (!ok || tr.look === "none" || tr.look === "wrong") f.missed++;
    fb = { ok, i }; phase = "fb"; phaseT = 0.6; G._reps++;
  }
  G.update = function (dt) {
    if (!unsub && RC.EyeTrack && eye.on()) unsub = RC.EyeTrack.onSample(onSample);
    phaseT -= dt;
    if (phaseT > 0) return;
    if (phase === "fix") { tr = newTarget(); tr.t0 = now(); phase = "target"; phaseT = showS; }
    else if (phase === "target") { judge(); phase = "ask"; phaseT = Infinity; }
    else if (phase === "fb") { fb = null; if (G._reps >= trials) { G.done = true; if (unsub) unsub(); return; } phase = "fix"; phaseT = rand(0.9, 1.6); tr = null; }
  };
  G.pointer = (e) => { if (e.type === "down" && phase === "ask") answer(cards.findIndex((r) => inRect(e.x, e.y, r))); };
  G.key = (k) => { if (/^[1-3]$/.test(k)) answer(Number(k) - 1); };
  G.status = () => (phase === "ask" ? { title: "Which letter did you see?", text: RC.device && RC.device.touch ? "Tap it." : "Tap it, or press 1, 2 or 3." }
    : phase === "fb" ? { title: fb.ok ? "Right!" : `It was ${tr.letter}`, text: `${G._reps} of ${trials}`, tone: fb.ok ? "good" : "warn" }
    : { title: "Look at the cross", text: "When a dot pops up, move only your eyes to it and read the letter." });
  G.debug = () => ({ phase, letter: tr && tr.letter, opts: tr && tr.opts, cards, target: tr && toStage(tr.fx, tr.fy), eye: eye.phase });
  G.draw = function (g, w, h) {
    W = w; H = h; bg(g, w, h, true); dots(g, w, trials, G._reps);
    const c = toStage(0.5, 0.5);
    if (phase === "fix") { g.strokeStyle = T.ink; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(c.x - 14, c.y); g.lineTo(c.x + 14, c.y); g.moveTo(c.x, c.y - 14); g.lineTo(c.x, c.y + 14); g.stroke(); }
    if (phase === "target" && tr) {
      const p = toStage(tr.fx, tr.fy);
      g.beginPath(); g.arc(p.x, p.y, size * 0.95, 0, TAU); g.fillStyle = alpha(T.accent, 0.18); g.fill();
      txt(g, tr.letter, p.x, p.y + 2, size, T.ink);
    }
    cards = [];
    if ((phase === "ask" || phase === "fb") && tr) {
      const cw = Math.min(110, (w - 120) / 3), gap = 20, x0 = w / 2 - (cw * 3 + gap * 2) / 2, y = c.y - cw / 2;
      tr.opts.forEach((l, i) => {
        const r = { x: x0 + i * (cw + gap), y, w: cw, h: cw }; cards.push(r);
        const hot = fb && (tr.opts[i] === tr.letter ? T.go : i === fb.i ? T.warn : null);
        rr(g, r.x, r.y, r.w, r.h, 16); g.fillStyle = hot ? alpha(hot, 0.3) : T.surface; g.fill();
        g.strokeStyle = alpha(T.ink, 0.15); g.lineWidth = 2; g.stroke();
        txt(g, l, r.x + r.w / 2, r.y + r.h / 2 + 2, cw * 0.5, T.ink);
        txt(g, String(i + 1), r.x + 14, r.y + 16, 12, T.muted, { font: T.mono, weight: 500 });
      });
    }
  };
  function eyeStats() {
    const ok = looks.filter((l) => l.result === "ok"), lat = (f) => M.median(ok.filter(f).map((l) => l.latency));
    return {
      measured: looks.filter((l) => l.result !== "nodata").length, ok: ok.length,
      latency: M.median(ok.map((l) => l.latency)), latencyLeft: lat((l) => l.dir === "left"), latencyRight: lat((l) => l.dir === "right"),
      gain: M.median(ok.map((l) => l.gain)), wrongWay: looks.filter((l) => l.result === "wrong").length,
      early: looks.filter((l) => l.result === "early").length, none: looks.filter((l) => l.result === "none").length,
    };
  }
  G.stats = function () {
    const weak = M.fieldWeak(field), name = (id) => REG[id].name;
    const rows = [["Letters read right", `${right} / ${right + wrong}`], ["Missed most", weak.length ? weak.slice(0, 3).map((id) => `${name(id)} (${field[id].missed} of ${field[id].shown})`).join(", ") : "No area more than the others"], eye.statsLine()];
    if (eye.summary().calError == null) return rows;
    const e = eyeStats();
    return rows.concat([
      ["Eye jumps measured", `${e.ok} of ${looks.length}`],
      ["Time to start the jump", ms(e.latency)],
      ["Start time, left / right", `${ms(e.latencyLeft)} / ${ms(e.latencyRight)}`],
      ["Jump size (100% = on the dot)", pct(e.gain)],
      ["Jumped the wrong way or too early", String(e.wrongWay + e.early)],
    ]);
  };
  G.eyeSummary = () => Object.assign({ kind: "saccades", letters: { right, wrong }, field: JSON.parse(JSON.stringify(field)) }, eye.summary(), eye.summary().calError != null ? eyeStats() : {});
  return withEyes(G, eye);
}

// ---- Follow the Dot: keep your eyes on a moving dot; tap when it turns green
const ROUND_S = 15, REST_S = 2.5;
function FollowDot(S) {
  const rounds = S.reps || 4, lvl = S.level || 2, G = base(S, rounds), eye = EyeSession();
  const period = { 1: 6, 2: 4.5, 3: 4 }[lvl] || 4.5;
  let phase = "rest", phaseT = 1.5, rt = 0, W = 800, H = 500, pos = { fx: 0.5, fy: 0.5 };
  let green = false, greenT = 0, nextGreen = rand(3, 6), shown = 0, caught = 0, falseTaps = 0, tapped = false;
  let samples = [], unsub = null; const perRound = [];
  // the dot's path in each round, as shares of the play area (0 to 1)
  function path(t, k) {
    const w = (TAU * t) / period;
    if (lvl === 1) return { fx: 0.5 + 0.42 * Math.sin(w), fy: 0.5 };
    if (lvl === 2) return k % 2 === 0 ? { fx: 0.5 + 0.42 * Math.sin(w), fy: 0.5 } : { fx: 0.5, fy: 0.5 + 0.42 * Math.sin(w) };
    return k % 2 === 0 ? { fx: 0.5 + 0.38 * Math.sin(w), fy: 0.5 - 0.38 * Math.cos(w) } : { fx: 0.5 + 0.42 * Math.sin(w), fy: 0.5 + 0.36 * Math.sin(2 * w) };
  }
  const toStage = (p) => { const A = area(W, H); return { x: A.x + p.fx * A.w, y: A.y + p.fy * A.h }; };
  function onSample(e) {
    if (!eye.on() || phase !== "move" || e.blink || eye.paused()) return;
    const p = RC.EyeTrack.raw(), d = toStage(pos); if (!p) return;
    samples.push({ t: e.t, gx: p.x, gy: (p.y * H) / W, tx: d.x / W, ty: d.y / W });
  }
  function endRound() {
    if (eye.on() && samples.length) { const r = M.pursuit(samples); if (r) perRound.push(r); }
    samples = []; G._reps++; G.events.push("success");
    if (G._reps >= rounds) { G.done = true; if (unsub) unsub(); return; }
    phase = "rest"; phaseT = REST_S;
  }
  function tap() {
    if (phase !== "move") return;
    if (green && !tapped) { caught++; tapped = true; G.events.push("tick"); } else if (!green) falseTaps++;
  }
  G.update = function (dt) {
    if (!unsub && RC.EyeTrack && eye.on()) unsub = RC.EyeTrack.onSample(onSample);
    if (phase === "rest") { phaseT -= dt; if (phaseT <= 0) { phase = "move"; rt = 0; } pos = path(0, G._reps); return; }
    rt += dt; pos = path(rt, G._reps);
    if (green) { greenT -= dt; if (greenT <= 0) green = false; }
    else if (rt >= nextGreen && rt < ROUND_S - 1.2) { green = true; greenT = 0.9; shown++; tapped = false; nextGreen = rt + rand(3, 6); }
    if (rt >= ROUND_S) { green = false; nextGreen = rand(3, 6); endRound(); }
  };
  G.pointer = (e) => { if (e.type === "down") tap(); };
  G.key = () => tap();
  G.status = () => (phase === "rest" ? { title: G._reps ? "Rest your eyes" : "Get ready", text: G._reps ? "Blink a few times." : "Follow the dot with your eyes, not your head." }
    : { title: "Follow the dot with your eyes", text: `Keep your head still. Tap when it turns green · round ${G._reps + 1} of ${rounds}`, tone: green ? "good" : undefined });
  G.debug = () => ({ phase, green, dot: toStage(pos), eye: eye.phase });
  G.draw = function (g, w, h) {
    W = w; H = h; bg(g, w, h, true); dots(g, w, rounds, G._reps);
    const A = area(w, h), p = toStage(pos);
    g.strokeStyle = alpha(T.ink, 0.06); g.lineWidth = 2; rr(g, A.x, A.y, A.w, A.h, 18); g.stroke();
    const r = { 1: 22, 2: 18, 3: 15 }[lvl] || 18;
    g.beginPath(); g.arc(p.x, p.y, r + 8, 0, TAU); g.fillStyle = alpha(green ? T.go : T.accent, 0.2); g.fill();
    g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fillStyle = green ? T.go : T.accent; g.fill();
    g.beginPath(); g.arc(p.x, p.y, 4, 0, TAU); g.fillStyle = T.ink; g.fill();
  };
  function eyeStats() {
    const m = (k) => M.median(perRound.map((r) => r[k]).filter((v) => v != null));
    return { rounds: perRound.length, onTarget: m("onTarget"), rawOnTarget: m("rawOnTarget"), lag: m("lag"), gain: m("gain"), jumpsPerS: m("jumpsPerS") };
  }
  G.stats = function () {
    const rows = [["Green flashes caught", `${caught} / ${shown}`], ["Taps when it wasn't green", String(falseTaps)], eye.statsLine()];
    if (eye.summary().calError == null || !perRound.length) return rows;
    const e = eyeStats();
    return rows.concat([
      ["Eyes on the dot", pct(e.onTarget)],
      ["Behind the dot by", ms(e.lag)],
      ["Following (100% = kept up)", pct(e.gain)],
      ["Catch-up jumps", e.jumpsPerS == null ? "–" : `${e.jumpsPerS.toFixed(1)} a second`],
    ]);
  };
  G.eyeSummary = () => Object.assign({ kind: "pursuits", flashes: { shown, caught, falseTaps } }, eye.summary(), eye.summary().calError != null ? eyeStats() : {});
  return withEyes(G, eye);
}

const brain = { control: "touch", mount: "", section: "scanning" };
[
  Object.assign({ id: "saccades", name: "Quick Looks", movement: "Saccades · eye movements",
    desc: "Look from the cross to the dot that pops up and read its letter. It finds the parts of your view you miss, then works on them. The camera can measure your eye jumps.",
    source: "Saccade training for oculomotor deficits after stroke and brain injury (vision therapy; Kerkhoff, neuro-optometric rehabilitation). Webcam eye tracking: MediaPipe Face Landmarker iris points.",
    params: { reps: [10, 20, 30], level: [1, 2, 3], durationS: null }, defaults: { reps: 20, level: 1, durationS: null },
    make: QuickLooks }, brain),
  Object.assign({ id: "pursuits", name: "Follow the Dot", movement: "Smooth pursuit · eye movements",
    desc: "Follow a moving dot with your eyes and tap when it turns green. The camera can measure how closely you follow.",
    source: "Smooth pursuit training used in vestibular and neuro-optometric rehabilitation. Webcam eye tracking: MediaPipe Face Landmarker iris points.",
    params: { reps: [3, 4, 6], level: [1, 2, 3], durationS: null }, defaults: { reps: 4, level: 1, durationS: null },
    make: FollowDot }, brain),
].forEach((d) => RC.register(d));

defineArt("saccades", '<path d="M54 32h12M60 26v12" stroke="var(--a-ink)" stroke-width="3" stroke-linecap="round"/><circle cx="96" cy="32" r="11" fill="var(--a-hi)" opacity=".5"/><text x="96" y="37" text-anchor="middle" font-size="14" font-weight="700" fill="var(--a-ink)">E</text><path d="M68 32h14" stroke="var(--a-go)" stroke-width="2.5" stroke-dasharray="3 3"/>');
defineArt("pursuits", '<path d="M14 32c14-22 30-22 46 0s32 22 46 0" fill="none" stroke="var(--a-mute)" stroke-width="2.5" stroke-dasharray="4 4" opacity=".6"/><circle cx="60" cy="32" r="9" fill="var(--a-go)"/><circle cx="60" cy="32" r="3" fill="var(--a-ink)"/>');
})();
