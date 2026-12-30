// Hand & fingers, part 4: grasp and pinch exercises counted by the computer's camera (MediaPipe Hand Landmarker,
// js/hand-worker.js). Gross grasp, tip pinch, lateral (key) pinch and tripod pinch.
//
// The camera sends one score a reading (a.hand: how open the hand is, or the gap of the pinch, small = closed; see
// js/handmeasure.js and the HANDS table in js/cammoves.js). The game learns the patient's own range from the first
// open-and-close, then counts a rep each time the hand closes, holds for the level's time, and opens again. A close
// only counts when the fingers the exercise names are the ones doing it (a.fit, HandMeasure.fingers): a Tripod Pinch
// with the thumb on the middle tip alone, or a Fingertip Pinch on the middle finger, says what to change instead. Done
// (Space, or the button) still counts one, for when the camera can't see the hand.
(() => {
"use strict";
const RC = window.RC;
const { clamp, lerp, TAU, T, alpha, rr, txt } = RC;
const { defineArt, inRect } = RC.kit;
const HM = RC.HandMeasure;
const REPS = { params: { reps: [8, 12, 16], level: [1, 2, 3], durationS: null }, defaults: { reps: 8, level: 1, durationS: null } };
const ease = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const FINGER_NAMES = ["index", "middle", "ring", "little"];
const DEBUG = typeof location !== "undefined" && /[?&]debug=1(&|$)/.test(location.search || "");
const emoji = (g, s, x, y, size) => txt(g, s, x, y, size, T.ink, { font: T.body, weight: 400 });

// The picture is a 3D hand that opens and closes as far as the patient's does (js/hand3d.js); the meter, the count and
// the Done button are drawn over it. Until three.js has loaded, or without WebGL, the flat scenes below stand in.
// ---- the flat scenes: (g, x, y, R, o) with o = { c: how closed 0..1, hold: share of the hold done 0..1, reps, goal,
// pop: 1 just after a rep fading to 0, t: seconds, ready }
const SCENES = {
  // Squeeze the lemon: it squashes as the hand closes, juice drips while held, the jug fills with each rep.
  grip(g, x, y, R, o) {
    const jx = x, jy = y + R * 0.75, jw = R * 0.9, jh = R * 0.8;
    // jug
    g.fillStyle = alpha(T.surface, 0.9); rr(g, jx - jw / 2, jy - jh / 2, jw, jh, 14); g.fill();
    const fill = clamp(o.reps / o.goal, 0, 1);
    g.save(); rr(g, jx - jw / 2, jy - jh / 2, jw, jh, 14); g.clip();
    g.fillStyle = "#ffd23f"; g.fillRect(jx - jw / 2, jy + jh / 2 - jh * fill, jw, jh * fill);
    g.fillStyle = alpha("#ffffff", 0.35); g.fillRect(jx - jw / 2, jy + jh / 2 - jh * fill, jw, 6);
    g.restore();
    g.strokeStyle = alpha(T.ink, 0.35); g.lineWidth = 3; rr(g, jx - jw / 2, jy - jh / 2, jw, jh, 14); g.stroke();
    // drips while the squeeze is held
    if (o.c > 0.6) for (let k = 0; k < 3; k++) {
      const ph = (o.t * 1.6 + k / 3) % 1, dy = lerp(y - R * 0.05, jy - jh / 2 + 6, ph);
      g.fillStyle = alpha("#ffc300", 1 - ph * 0.5); g.beginPath(); g.ellipse(x + (k - 1) * 10, dy, 5, 8, 0, 0, TAU); g.fill();
    }
    // lemon, squashed by the squeeze
    const sq = ease(o.c);
    g.save(); g.translate(x, y - R * 0.35); g.scale(1 + sq * 0.25, 1 - sq * 0.35); emoji(g, "🍋", 0, 0, R * 0.9); g.restore();
    // hands either side, closing in
    const gx = R * (0.95 - sq * 0.3);
    emoji(g, "🫲", x - gx, y - R * 0.35, R * 0.5); emoji(g, "🫱", x + gx, y - R * 0.35, R * 0.5);
  },
  // Pick the berries: thumb and finger close on the berry, a held pinch lifts it into the bowl.
  tip(g, x, y, R, o) { pincher(g, x, y, R, o, "🫐", "🥣"); },
  tripod(g, x, y, R, o) {
    // Pick up a pencil: one star for each
    const lx = x - R * 1.1, ly = y + R * 0.7, n = o.goal, gap = (R * 2.2) / Math.max(1, n - 1);
    g.strokeStyle = alpha(T.ink, 0.25); g.lineWidth = 2; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(lx - 10, ly + 22); g.lineTo(lx + R * 2.2 + 10, ly + 22); g.stroke(); g.setLineDash([]);
    for (let k = 0; k < n; k++) emoji(g, k < o.reps ? "⭐" : "·", lx + k * gap, ly, k < o.reps ? Math.min(30, gap * 0.9) : 22);
    const px = lx + Math.min(o.reps, n - 1) * gap, sq = ease(o.c);
    const up = o.c > 0.6 ? o.hold * R * 0.25 : 0; // lifted while the pinch is held
    g.save(); g.translate(px, ly - R * 0.45 - up); g.rotate(-0.5); emoji(g, "✏️", 0, 0, R * 0.7); g.restore();
    // three fingertips meeting
    const sp = R * 0.22 * (1 - sq);
    [[-1, "#4cc9f0"], [0, "#06d6a0"], [1, "#ffb703"]].forEach(([k, col]) => {
      const a = -Math.PI / 2 + k * 2.1, fx = x + Math.cos(a) * (R * 0.12 + sp), fy = y - R * 0.6 + Math.sin(a) * (R * 0.12 + sp);
      g.beginPath(); g.arc(fx, fy, R * 0.09, 0, TAU); g.fillStyle = col; g.fill();
    });
    txt(g, "thumb · index · middle", x, y - R * 0.95, 14, T.muted, { font: T.body, weight: 500 });
  },
  // Turn the key: a held key pinch turns the key, the padlock pops open on each rep.
  key(g, x, y, R, o) {
    const open = o.pop > 0.05;
    g.fillStyle = alpha(T.surface, 0.9); rr(g, x - R * 0.7, y - R * 0.55, R * 1.4, R * 1.4, 24); g.fill();
    emoji(g, open ? "🔓" : "🔒", x, y + R * 0.15, R * 0.95);
    const turn = o.c > 0.6 ? ease(o.hold) * Math.PI / 2 : 0, sq = ease(o.c);
    g.save(); g.translate(x + R * 0.95, y - R * 0.55); g.rotate(-0.6 + turn); emoji(g, "🔑", 0, 0, R * (0.5 + sq * 0.12)); g.restore();
    txt(g, `${o.reps} unlocked`, x, y + R * 1.05, 18, T.muted, { font: T.body, weight: 600 });
  },
};
// Thumb from below, index from above, closing on the item; a finished pinch flies the item to the bowl.
function pincher(g, x, y, R, o, item, bowl) {
  const sq = ease(o.c), gapY = R * (0.55 - sq * 0.42), lift = o.c > 0.6 ? ease(o.hold) * R * 0.35 : 0;
  const by = y + R * 0.95;
  emoji(g, bowl, x + R * 1.05, by, R * 0.7);
  txt(g, `${o.reps}`, x + R * 1.05, by + R * 0.42, 18, T.muted, { font: T.body, weight: 700 });
  if (o.pop > 0.05) { const k = 1 - o.pop; emoji(g, item, lerp(x, x + R * 1.05, k), lerp(y - lift, by - R * 0.2, k) - Math.sin(k * Math.PI) * R * 0.5, R * 0.32); }
  else emoji(g, item, x, y - lift, R * 0.32);
  const finger = (dir, col) => {
    const fy = y - lift + dir * (gapY + R * 0.1);
    g.fillStyle = col; rr(g, x - R * 0.13, dir < 0 ? fy - R * 0.9 : fy, R * 0.26, R * 0.9, R * 0.13); g.fill();
    g.fillStyle = alpha("#ffffff", 0.5); g.beginPath(); g.ellipse(x, fy + (dir < 0 ? -R * 0.08 : R * 0.08), R * 0.07, R * 0.05, 0, 0, TAU); g.fill();
  };
  finger(-1, "#f4b183"); finger(1, "#e89f6f");
  txt(g, "index", x - R * 0.45, y - R * 0.75, 14, T.muted, { font: T.body, weight: 500 });
  txt(g, "thumb", x - R * 0.45, y + R * 0.75, 14, T.muted, { font: T.body, weight: 500 });
}

function HandCam(S, spec) {
  const G = { S, events: [], done: false, _reps: 0, reps() { return this._reps; }, goal() { return S.reps; } };
  const hold = spec.hold[S.level] != null ? spec.hold[S.level] : 1;
  const ctr = HM.gripCounter({ minSpan: spec.minSpan, hold });
  // Key Pinch on Medium and Hard: keep the pinch and turn the hand, like turning a key (asked for by Spero Rehab's
  // therapists, Dec 2026). The turn is how far the knuckle line has turned since the pinch closed.
  const need = spec.turn ? spec.turn[S.level] || 0 : 0;
  let turn0 = null, turned = 0, wasClosed = false, notTurned = 0, turns = [], turnQ = [];
  let t = 0, seen = false, lastCount = 0, lastShort = 0, lastWrong = 0, lastTap = -9, pop = 0, world = null, lastT = null, drawnReps = 0, flash = null, flashT = 0, cam = 0, holds = [], c = 0, since = 0;
  const btn = { x: 0, y: 0, w: 0, h: 0 };
  let lastMiss = null, lastFit = null;
  // What to change when the wrong fingers close (the why from HandMeasure.fingers). Grip names the finger left out.
  const fixWord = (why) => (spec.fix && spec.fix[why]) || (FINGER_NAMES.includes(why) ? `Curl your ${why} finger in too` : spec.cue);
  function rep(fromCam) {
    if (G.done) return;
    G._reps++; pop = 1; G.events.push(G._reps >= S.reps ? "big" : "success");
    if (fromCam) { cam++; holds.push(ctr.best); }
    if (G._reps >= S.reps) G.done = true;
  }
  function tap() { const now = performance.now() / 1000; if (G.done || now - lastTap < 0.35) return; lastTap = now; rep(false); } // real time: the game's clock stops while the camera can't see the hand
  G.update = function (dt, a) {
    t += dt; pop = Math.max(0, pop - dt * 1.6); flashT = Math.max(0, flashT - dt);
    since += dt;
    if (a && a.hand != null && !a.demo) { // a new camera reading (about 20 a second): time holds between readings
      if (a.fit) lastFit = a.fit;
      seen = true; ctr.feed(a.hand, Math.min(0.5, since), a.fit); since = 0;
      c = ctr.ready ? 1 - ctr.share : c + (0 - c) * Math.min(1, dt * 4);
      if (need) {
        // the middle of the last five readings, so one jumpy reading can't finish the turn on its own
        if (a.turn != null) { turnQ.push(a.turn); if (turnQ.length > 5) turnQ.shift(); }
        const tv = turnQ.length ? turnQ.slice().sort((x, y) => x - y)[turnQ.length >> 1] : null;
        if (ctr.closed && !wasClosed) { turn0 = tv; turned = 0; }
        if (ctr.closed && tv != null) { if (turn0 == null) turn0 = tv; turned = Math.max(turned, Math.abs(((tv - turn0 + 540) % 360) - 180)); }
      }
      if (ctr.count > lastCount) {
        lastCount = ctr.count;
        if (need && turned < need) { notTurned++; flash = "Keep pinching and turn the key"; flashT = 2.2; }
        else { if (need) turns.push(turned); rep(true); }
        ctr.best = 0; // after rep() has kept it as this hold's length
      }
      if (!ctr.closed) { turn0 = null; turned = 0; }
      wasClosed = ctr.closed;
      if (ctr.short > lastShort) { lastShort = ctr.short; ctr.best = 0; flash = `Hold it for ${hold} s before you let go`; flashT = 2.2; }
      if (ctr.wrong > lastWrong) { lastWrong = ctr.wrong; ctr.best = 0; flash = `Not counted: ${fixWord(lastMiss)}`; flashT = 2.6; }
      if (ctr.miss) lastMiss = ctr.miss;
    }
  };
  G.key = (k) => { if (k === " " || k === "Enter") tap(); };
  G.pad = () => tap();
  G.pointer = (ev) => { if (ev.type === "down" && inRect(ev.x, ev.y, btn)) tap(); };
  G.padLabels = () => ["Done"];
  // The gauge in the header shows how closed the hand is, as a share of the patient's own range.
  G.camShown = () => (ctr.ready ? Math.round(c * 100) : 0);
  G.status = function () {
    if (flashT > 0) return { title: flash, text: `${G._reps} of ${S.reps} done`, tone: "warn" };
    if (!S.camera || !seen) return { title: spec.cue, text: `${G._reps} of ${S.reps} done · press Done if the camera can't see your hand` };
    if (!ctr.ready) return { title: spec.learn, text: "The camera is learning how far your hand opens and closes." };
    if (ctr.miss) return { title: fixWord(ctr.miss), text: spec.which, tone: "warn" };
    if (ctr.closed && need && turned < need) return { title: "Now turn the key", text: `Keep pinching and turn your hand · ${Math.round(turned)}° of ${need}°`, tone: "good" };
    if (ctr.closed) return ctr.held >= hold ? { title: "Now let go", text: spec.release, tone: "good" } : { title: "Hold it", text: `${Math.max(0, hold - ctr.held).toFixed(1)} s`, tone: "good" };
    return { title: spec.cue, text: `${G._reps} of ${S.reps} done` };
  };
  G.stats = () => {
    const out = [["Completed", `${G._reps} / ${S.reps}`], ["Counted by the camera", `${cam}`], ["Active time", RC.fmtTime(t)]];
    if (holds.length) out.push(["Average hold", `${(holds.reduce((s, x) => s + x, 0) / holds.length).toFixed(1)} s`]);
    if (ctr.short) out.push(["Let go too soon", `${ctr.short}`]);
    if (turns.length) out.push(["Average key turn", `${Math.round(turns.reduce((s, x) => s + x, 0) / turns.length)}°`]);
    if (notTurned) out.push(["Let go before turning the key", `${notTurned}`]);
    if (ctr.wrong) out.push(["Not counted: other fingers", `${ctr.wrong}`]);
    return out;
  };
  G.debug = () => ({ kind: "hand", ready: ctr.ready, share: ctr.share, closed: ctr.closed, held: ctr.held, count: ctr.count, wrong: ctr.wrong, miss: ctr.miss, view: world ? "3d" : "2d" });
  const P3 = RC.Play3D, S3 = RC.Scene3D, quality = S3 ? S3.quality() : { sample: () => 2 };
  if (P3) P3.ensure();
  G.dispose = () => { if (world) { world.dispose(); world = null; } };
  const guard = S3 ? S3.guard : (G, f) => f;
  G.draw = guard(G, function (g, W, H, a, now) {
    g.fillStyle = T.stage; g.fillRect(0, 0, W, H);
    const dt = lastT == null || now == null ? 0 : clamp(now - lastT, 0, 0.05), q = world ? quality.sample() : 0; lastT = now;
    if (!world && P3 && P3.ready()) world = P3.create(spec.id, S);
    const panel = (x, y, w, h) => { if (!world) return; g.fillStyle = alpha(T.surface, 0.86); rr(g, x, y, w, h, 22); g.fill(); }; // keeps words readable over the 3D scene
    const timeShare = hold > 0 ? clamp(ctr.held / hold, 0, 1) : ctr.closed ? 1 : 0, holdShare = need ? Math.min(timeShare, clamp(turned / need, 0, 1)) : timeShare;
    if (world) {
      world.lowQuality(q >= 1);
      const pr = (g.getTransform ? g.getTransform().a : 1) * (q >= 1 ? 0.6 : 1);
      g.drawImage(world.frame(W, H, pr, { c, closed: ctr.closed, hold: ctr.closed ? holdShare : 0, reps: G._reps, goal: S.reps, pop, fresh: G._reps > drawnReps }, now || 0, dt), 0, 0, W, H);
      drawnReps = G._reps;
    }
    // progress dots
    panel(W / 2 - Math.min(26, (W - 80) / Math.max(1, S.reps)) * S.reps / 2 - 10, 108, Math.min(26, (W - 80) / Math.max(1, S.reps)) * S.reps + 20, 28);
    const n = S.reps, dg = Math.min(26, (W - 80) / Math.max(1, n)), dx0 = W / 2 - ((n - 1) * dg) / 2;
    for (let k = 0; k < n; k++) { g.beginPath(); g.arc(dx0 + k * dg, 122, 6, 0, TAU); g.fillStyle = k < G._reps ? T.go : alpha(T.ink, 0.15); g.fill(); }
    // left to right: the scene, the meter, then the count and Done (kept clear of the camera window in the
    // bottom-right corner)
    // tight: a phone held upright (under 480 wide), where the three have to share very little width
    const narrow = W < 760, tight = W < 480, sx = tight ? W * 0.24 : narrow ? W * 0.36 : W * 0.3, R = Math.min(tight ? W * 0.19 : narrow ? W * 0.22 : W * 0.16, H * 0.22);
    const sy = H * 0.55;
    if (!world) SCENES[spec.scene](g, sx, sy, R, { c, hold: ctr.closed ? holdShare : 0, reps: G._reps, goal: S.reps, pop, t, ready: ctr.ready });
    // the meter: how closed the hand is, the line where a squeeze counts, and the hand opening and closing while the
    // camera learns its range
    // both panels start below the row of progress dots (y 108 to 136), which they used to cover on a short stage
    const TOP = 146, mx = tight ? W * 0.57 : narrow ? W * 0.72 : W * 0.56, mh = Math.max(80, Math.min(H * 0.48, 290, H - TOP - 38 - 64)), my = Math.max(H * 0.56 - mh / 2, TOP + 38), mw = 34;
    panel(mx - (tight ? 38 : 44), my - 38, tight ? 76 : 88, mh + 74);
    g.fillStyle = world ? alpha(T.ink, 0.1) : alpha(T.surface, 0.9); rr(g, mx - mw / 2, my, mw, mh, mw / 2); g.fill();
    const fillH = mh * clamp(c, 0, 1);
    g.fillStyle = ctr.closed ? T.go : alpha(T.accent, 0.85); rr(g, mx - mw / 2 + 4, my + mh - fillH, mw - 8, Math.max(0, fillH), (mw - 8) / 2); g.fill();
    const zy = my + mh * 0.35; // closed = the top 65% of "how closed"
    g.strokeStyle = T.ink; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(mx - mw / 2 - 8, zy); g.lineTo(mx + mw / 2 + 8, zy); g.stroke(); g.setLineDash([]);
    txt(g, spec.closedWord, mx, my - 18, 15, T.ink, { font: T.body, weight: 700 });
    txt(g, "Open", mx, my + mh + 18, 15, T.muted, { font: T.body, weight: 600 });
    if (!narrow && !world) txt(g, "counts above the line", mx + mw / 2 + 12, zy, 13, T.muted, { font: T.body, weight: 500, align: "left" });
    if (!ctr.ready && seen) emoji(g, Math.floor(t * 1.2) % 2 ? "✊" : "🖐️", mx, my + mh * 0.68, 36);
    // count with the hold ring, and the Done button
    const cx = tight ? W * 0.84 : narrow ? W * 0.88 : W * 0.705, rr0 = tight ? 32 : narrow ? 38 : 54, cy = Math.max(H * 0.36, TOP + rr0 + 16), pw = tight ? 46 : narrow ? 62 : 86;
    panel(cx - pw, cy - rr0 - 16, pw * 2, rr0 * 2 + 118);
    g.beginPath(); g.arc(cx, cy, rr0, 0, TAU); g.fillStyle = alpha(T.surface, 0.95); g.fill();
    if (ctr.closed && hold > 0) { g.beginPath(); g.arc(cx, cy, rr0 - 4, -Math.PI / 2, -Math.PI / 2 + TAU * holdShare); g.strokeStyle = T.go; g.lineWidth = 8; g.lineCap = "round"; g.stroke(); }
    txt(g, `${G._reps}/${S.reps}`, cx, cy, narrow ? 24 : 32, T.ink, { font: T.body });
    btn.w = tight ? 84 : narrow ? 100 : 140; btn.h = 46; btn.x = cx - btn.w / 2; btn.y = cy + rr0 + 18;
    rr(g, btn.x, btn.y, btn.w, btn.h, 14); g.fillStyle = alpha(T.ink, 0.08); g.fill();
    txt(g, "Done", cx, btn.y + btn.h / 2, 19, T.ink, { font: T.body, weight: 700 });
    if (!(RC.device && RC.device.touch)) txt(g, "or press Space", cx, btn.y + btn.h + 15, 12, T.muted, { font: T.body, weight: 400 });
    if (DEBUG) debugPanel(g, W);
  });
  // With ?debug=1 in the address: what the finger check measured on the last reading and which rule fails, so a
  // missed pinch can be reported with real numbers. Gaps are in hand sizes x 100 (see HandMeasure.flat).
  function debugPanel(g, W) {
    const F = HM.FIT, f = lastFit, d = f && f.d, L = [];
    if (spec.id === "tripod") {
      L.push("Tripod check (debug): gaps in hand sizes x 100");
      L.push(d ? `thumb-index ${Math.round(d.ti)}   thumb-middle ${Math.round(d.tm)}   index-middle ${Math.round(d.im)}` : "no hand reading yet");
      L.push(`Counts when: thumb-index and thumb-middle both under ${F.NEAR}, within ${F.SPREAD} of each other, index-middle under ${F.IM}`);
      if (d) {
        const far = Math.max(d.ti, d.tm), near = Math.min(d.ti, d.tm);
        L.push(f.ok ? "Fingers: OK" : f.why === "apart" && near > F.NEAR ? `Fails: both tips over ${F.NEAR} from the thumb`
          : f.why === "apart" ? `Fails: index-middle ${Math.round(d.im)} is over ${F.IM}`
          : far > F.NEAR ? `Fails: ${f.why} tip ${Math.round(far)} from the thumb, over ${F.NEAR}` : `Fails: ${f.why} tip ${Math.round(far - near)} further than the other, over ${F.SPREAD}`);
      }
    } else L.push(`Finger check (debug): ${f ? (f.ok ? "OK" : "fails: " + f.why) : "no hand reading yet"}`);
    L.push(`Closed ${ctr.ready ? Math.round((1 - ctr.share) * 100) + "% (counts over 65%)" : "- (still learning the range)"}   held ${ctr.held.toFixed(1)} s of ${hold} s   counted ${ctr.count}   wrong ${ctr.wrong}`);
    const w = Math.min(W - 24, 640), h = 14 + L.length * 20;
    g.fillStyle = alpha(T.surface, 0.94); rr(g, 12, 12, w, h, 10); g.fill();
    L.forEach((line, i) => txt(g, line, 22, 24 + i * 20, 13, i === 0 ? T.ink : T.muted, { font: T.body, weight: i === 0 ? 700 : 500, align: "left" }));
  }
  return G;
}

const DEFS = [
  { id: "grip", name: "Grip & Release", movement: "Whole-hand grasp",
    desc: "Make a tight fist, hold it, then open your hand wide. The camera counts each one.", source: "FitMi gross grasp; GRASP hand strengthening.",
    spec: { scene: "grip", cue: "Squeeze your hand into a fist", learn: "Open your hand wide, then make a fist", release: "Open your fingers wide", closedWord: "Fist", minSpan: 22, hold: { 1: 1, 2: 2, 3: 3 }, which: "All four fingers curl in, as far as you can." } },
  { id: "tippinch", name: "Fingertip Pinch", movement: "Tip pinch · thumb tip to index tip",
    desc: "Touch the tip of your thumb to the tip of your index finger, like picking up a bead. The camera counts each one.", source: "Tip pinch, one of the pinch grips practised in hand therapy.",
    spec: { scene: "tip", cue: "Pinch your thumb tip to your index tip", learn: "Spread your thumb and finger, then pinch the tips", release: "Open your thumb and finger", closedWord: "Pinch", minSpan: 28, hold: { 1: 0.5, 2: 1, 3: 2 }, which: "Only your thumb and index finger touch. Keep the other fingers relaxed.",
      fix: { far: "Touch your thumb tip to your index tip", swap: "That is your middle finger. Pinch with your index finger", middle: "Only your index finger touches your thumb. Move your middle finger away" } } },
  { id: "keypinch", name: "Key Pinch", movement: "Lateral pinch · thumb pad to side of index",
    desc: "Press your thumb pad against the side of your bent index finger, like holding a key. On Medium and Hard, keep pinching and turn the key. The camera counts each one.", source: "Lateral (key) pinch, one of the pinch grips practised in hand therapy.",
    spec: { scene: "key", cue: "Press your thumb to the side of your index finger", learn: "Lift your thumb away, then press it to your finger's side", release: "Lift your thumb away", closedWord: "Pinch", minSpan: 18, hold: { 1: 1, 2: 2, 3: 3 }, turn: { 1: 0, 2: 30, 3: 45 }, which: "Your thumb pad presses the side of your index finger.",
      fix: { far: "Press your thumb to the side of your index finger", tip: "Press the side of your index finger, not its tip", middle: "Press on your index finger, not your middle finger" } } },
  { id: "tripod", name: "Tripod Pinch", movement: "Tripod pinch · thumb, index and middle tips",
    desc: "Open your thumb, index and middle finger wide, then close them so all three tips touch at one point, the way you hold a pencil. The camera counts each one.", source: "Three-jaw chuck (tripod) pinch, practised in hand therapy as the grip for holding a pencil.",
    spec: { scene: "tripod", cue: "Close your three fingers. Make the tips touch", learn: "Open your three fingers wide, then make the tips touch", release: "Open your three fingers wide", closedWord: "Touch", minSpan: 24, hold: { 1: 1, 2: 2, 3: 3 }, which: "Thumb, index and middle tips all touch at one point.",
      fix: { index: "Bring your index finger in too", middle: "Bring your middle finger in too", apart: "Make all three tips touch at one point" } } },
];
// Grip, Fingertip Pinch and Key Pinch were registered in js/games/hand.js (their place in the library); they get the
// camera game here. Tripod Pinch is new and goes in after Key Pinch.
for (const d of DEFS) {
  const { spec, ...entry } = d, old = RC.exercise(d.id);
  const full = Object.assign({ section: "hand", control: "guided", pad: "done", make: (S) => HandCam(S, Object.assign({ id: d.id }, spec)) }, REPS, entry);
  if (old) Object.assign(old, full);
  else {
    RC.register(full);
    const L = RC.EXERCISES, i = L.findIndex((x) => x.id === "keypinch");
    if (i >= 0) L.splice(i + 1, 0, L.pop());
  }
}

// Library icons
defineArt("grip", '<circle cx="46" cy="32" r="16" fill="#ffd23f" opacity=".85"/><path d="M70 20 Q86 32 70 44" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/><path d="M80 14 Q100 32 80 50" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round" opacity=".5"/>');
defineArt("tippinch", '<rect x="52" y="4" width="14" height="24" rx="7" fill="var(--a-mute)" opacity=".5"/><rect x="52" y="38" width="14" height="24" rx="7" fill="var(--a-mute)" opacity=".5"/><circle cx="59" cy="33" r="5" fill="var(--a-hi)"/><path d="M76 33 H96 M90 28 L96 33 L90 38" fill="none" stroke="var(--a-go)" stroke-width="2.5" stroke-linecap="round"/>');
defineArt("keypinch", '<rect x="30" y="18" width="40" height="28" rx="6" fill="var(--a-mute)" opacity=".4"/><circle cx="82" cy="32" r="9" fill="none" stroke="var(--a-hi)" stroke-width="4"/><path d="M73 32 H52 M58 32 V38 M64 32 V36" stroke="var(--a-hi)" stroke-width="4" stroke-linecap="round"/>');
defineArt("tripod", '<circle cx="50" cy="22" r="6" fill="#4cc9f0"/><circle cx="66" cy="22" r="6" fill="#06d6a0"/><circle cx="58" cy="36" r="6" fill="#ffb703"/><path d="M58 44 L80 60" stroke="var(--a-hi)" stroke-width="4" stroke-linecap="round"/>');
})();
