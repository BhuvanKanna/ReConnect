// How it works (how.html): two scroll stories drawn in code, one for the patient and one for the therapist.
// Each story is a tall section with a sticky stage. Scroll sets one value, s (stage heights scrolled into the
// section), eased each frame; the drawing and every caption read that same s, so scrolling back up plays it
// in reverse. Captions carry the words (real text in the page); the canvas only illustrates them. Everything
// shown is an illustration: the names are real exercises, the numbers are examples.
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FG = "244,242,236", ACC = "154,184,159", HURT = "236,128,100", BG = "29,32,36";
  const FONT = '"Atkinson Hyperlegible Next", system-ui, sans-serif', HEAD = '"Archivo", "Atkinson Hyperlegible Next", sans-serif';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const sm = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const win = (s, a, b) => sm((s - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
  const col = (rgb, a) => `rgba(${rgb},${clamp(a)})`;

  // ---------------------------------------------------------------- drawing helpers (per canvas)
  function kit(ctx, st) {
    const K = {};
    K.line = (pts, rgb, a, w) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.strokeStyle = col(rgb, a); ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(); };
    K.dot = (x, y, r, rgb, a) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col(rgb, a); ctx.fill(); };
    K.rr = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
    K.text = (str, x, y, px, rgb, a, weight = 500, align = "left", head = false) => {
      ctx.font = `${weight} ${Math.round(px)}px ${head ? HEAD : FONT}`; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = col(rgb, a); ctx.fillText(str, x, y);
    };
    K.panel = (x, y, w, h, a, r) => { K.rr(x, y, w, h, r); ctx.fillStyle = col("37,40,45", 0.97 * a); ctx.fill(); ctx.strokeStyle = col(FG, 0.14 * a); ctx.lineWidth = 1; ctx.stroke(); };
    // the 30-day plan as a 6 x 5 grid; cell(i) gives each day's box
    const scatter = Array.from({ length: 30 }, (_, i) => { const f = (v) => v - Math.floor(v); return [(f(Math.sin(i * 91.7) * 43758.5) - 0.5) * 2.4, (f(Math.sin(i * 12.9 + 4) * 24634.6) - 0.5) * 1.8]; });
    K.grid = (cx, cy, S, alpha, form, paint) => {
      if (alpha <= 0.001) return null;
      const cols = 6, c = (S * 0.9) / cols, gap = c * 0.14, cw = c - gap, x0 = cx - (cols * c) / 2, y0 = cy - (5 * c) / 2;
      const boxes = [];
      for (let i = 0; i < 30; i++) {
        const gx = x0 + (i % cols) * c + gap / 2, gy = y0 + Math.floor(i / cols) * c + gap / 2, k = ease(form * 1.5 - i * 0.017);
        const x = lerp(cx + scatter[i][0] * S * 0.5, gx, k), y = lerp(cy + scatter[i][1] * S * 0.5, gy, k);
        const p = paint ? paint(i) : {};
        const a = alpha * k * (p.dim != null ? p.dim : 1);
        K.rr(x, y, cw, cw, cw * 0.16);
        if (p.fill) { ctx.fillStyle = col(p.fill, (p.fillA != null ? p.fillA : 1) * a); ctx.fill(); }
        ctx.strokeStyle = col(p.stroke || FG, (p.stroke ? 0.9 : 0.3) * a); ctx.lineWidth = p.stroke ? 2 : 1.2; ctx.stroke();
        K.text(String(i + 1), x + cw * 0.14, y + cw * 0.24, Math.max(10, cw * 0.22), p.fill && p.fill !== "60,64,70" ? BG : FG, (p.fill ? 0.95 : 0.55) * a, 600);
        if (p.mark) K.text(p.mark, x + cw * 0.5, y + cw * 0.66, Math.max(10, cw * 0.24), p.fill ? BG : ACC, 0.95 * a, 700, "center", true);
        if (p.dots) for (let d = 0; d < p.dots; d++) K.dot(x + cw * (0.2 + d * 0.2), y + cw * 0.72, Math.max(1.6, cw * 0.055), p.fill ? BG : FG, 0.8 * a);
        if (p.flag) K.dot(x + cw * 0.82, y + cw * 0.2, Math.max(3, cw * 0.09), HURT, a);
        boxes.push([x, y, cw]);
      }
      return { x0, y0, c, cols, w: cols * c, h: 5 * c, boxes };
    };
    return K;
  }

  // ---------------------------------------------------------------- the patient's day
  function patient(ctx, K, s, W, H, box, mobile, time) {
    const { cx, cy, S } = box;
    const figure = (fcx, fcy, FS, alpha, a, arc, rep) => {
      if (alpha <= 0.001) return;
      const k = FS / 260, P = (x, y) => [fcx + x * k, fcy + y * k];
      const hip = P(-30, 40), sh = P(-30, -44), neck = P(-27, -54), head = P(-22, -74), knee = P(28, 42), ankle = P(30, 104), toe = P(48, 106);
      const up = 44 * k, fo = 42 * k, dir = [Math.sin(a), Math.cos(a)];
      const el = [sh[0] + dir[0] * up, sh[1] + dir[1] * up], hand = [el[0] + dir[0] * fo, el[1] + dir[1] * fo];
      K.line([P(-52, 46), P(36, 46)], FG, 0.16 * alpha, 2 * k); K.line([P(-52, 46), P(-56, -34)], FG, 0.16 * alpha, 2 * k);
      K.line([P(-50, 46), P(-50, 108)], FG, 0.12 * alpha, 2 * k); K.line([P(30, 46), P(30, 108)], FG, 0.12 * alpha, 2 * k);
      K.line([P(-90, 110), P(90, 110)], FG, 0.1 * alpha, 1.5 * k);
      const bw = 3.2 * k;
      K.line([hip, sh, neck], FG, 0.85 * alpha, bw); K.line([hip, knee, ankle, toe], FG, 0.85 * alpha, bw);
      ctx.beginPath(); ctx.arc(head[0], head[1], 15 * k, 0, Math.PI * 2); ctx.strokeStyle = col(FG, 0.85 * alpha); ctx.lineWidth = bw; ctx.stroke();
      K.line([sh, P(-24, -4), P(-6, 22)], FG, 0.24 * alpha, bw);
      if (arc > 0) {
        const r = 34 * k;
        ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.arc(sh[0], sh[1], r, Math.PI / 2 - a, Math.PI / 2); ctx.closePath(); ctx.fillStyle = col(ACC, 0.18 * arc * alpha); ctx.fill();
        ctx.beginPath(); ctx.arc(sh[0], sh[1], r, Math.PI / 2 - a, Math.PI / 2); ctx.strokeStyle = col(ACC, 0.95 * arc * alpha); ctx.lineWidth = 2 * k; ctx.stroke();
        K.line([sh, [sh[0], sh[1] + up + fo]], ACC, 0.35 * arc * alpha, 1.5 * k);
      }
      K.line([sh, el, hand], arc > 0 ? ACC : FG, alpha, bw * 1.15);
      for (const p of [sh, el, hand, hip, knee, ankle]) K.dot(p[0], p[1], 3.6 * k, FG, 0.9 * alpha);
      if (arc > 0) {
        K.dot(sh[0], sh[1], 6 * k, ACC, arc * alpha);
        const lx = sh[0] + 54 * k, ly = sh[1] - 52 * k;
        K.text(`${Math.round((a * 180) / Math.PI)}°`, lx, ly, 30 * k, ACC, arc * alpha, 800, "left", true);
        K.text("Shoulder", lx, ly + 22 * k, Math.max(12, 12 * k), FG, 0.65 * arc * alpha);
        if (rep != null) { const q = P(-150, -118); K.text(`Rep ${rep} of 10`, q[0], q[1], Math.max(13, 14 * k), FG, 0.8 * arc * alpha, 600); }
      }
    };
    const sway = reduce ? 0 : Math.sin(time / 900) * 0.05;
    const heroA = 1 - win(s, 0.6, 1.1);
    const camIn = win(s, 4.2, 4.6) * (1 - win(s, 6.15, 6.45));
    const reps = clamp((s - 4.65) / 1.3) * 3, lift = (145 * Math.PI) / 180 * (0.5 - 0.5 * Math.cos(Math.PI * 2 * reps));
    const ang = camIn > 0.01 ? lerp(0.14 + sway, lift + 0.14, win(s, 4.5, 4.7)) : 0.14 + sway;
    figure(cx, cy, S * (mobile ? 0.95 : 1), Math.max(heroA, camIn), ang, camIn * win(s, 4.5, 4.75), Math.min(3, Math.floor(reps + 1e-4)) + (reps >= 3 ? 0 : 1));

    // plan, then today
    const todayP = win(s, 2.65, 2.95);
    K.grid(cx, cy, S * lerp(1, 0.86, todayP), win(s, 1.0, 1.6) * (1 - win(s, 2.9, 3.3)), win(s, 0.95, 1.9), (i) => (i === 3 ? (todayP > 0 ? { fill: ACC, fillA: todayP } : {}) : { dim: 1 - todayP * 0.8, dots: i % 7 === 6 ? 0 : 1 + (i % 3) }));
    const lp = win(s, 2.9, 3.6) * (1 - win(s, 3.95, 4.3));
    if (lp > 0.001) {
      const LIST = [["Lantern Lift", "Shoulder flexion", "Just right"], ["Wrist Bend", "Wrist flexion and extension", "Easy"], ["Grip & Release", "Whole-hand grasp", "10 reps"], ["Quick Looks", "Eye movements", "Level 1"]];
      const w = S * 0.98, rh = S * 0.15, h = rh * 4 + S * 0.2, x = cx - w / 2, y = cy - h / 2, f = Math.max(13, S * 0.045), a0 = ease(lp * 2);
      K.panel(x, y, w, h, a0, S * 0.03);
      K.text("Today", x + S * 0.05, y + S * 0.09, f * 1.25, FG, a0, 800, "left", true);
      K.text("2 of 4 done", x + w - S * 0.05, y + S * 0.09, f * 0.85, FG, 0.65 * a0, 500, "right");
      LIST.forEach((r, i) => {
        const k = ease((lp - 0.2 - i * 0.12) * 3), ry = y + S * 0.18 + i * rh + rh / 2 + (1 - k) * 10;
        K.line([[x + S * 0.05, ry - rh / 2], [x + w - S * 0.05, ry - rh / 2]], FG, 0.12 * k, 1);
        ctx.beginPath(); ctx.arc(x + S * 0.08, ry, S * 0.022, 0, Math.PI * 2);
        if (i < 2) { ctx.fillStyle = col(FG, 0.9 * k); ctx.fill(); } else { ctx.strokeStyle = col(i === 2 ? ACC : FG, (i === 2 ? 1 : 0.4) * k); ctx.lineWidth = 1.8; ctx.stroke(); }
        K.text(r[0], x + S * 0.14, ry - f * 0.42, f, FG, k, 700);
        K.text(r[1], x + S * 0.14, ry + f * 0.62, f * 0.82, FG, 0.6 * k);
        K.text(r[2], x + w - S * 0.05, ry, f * 0.85, i === 2 ? ACC : FG, (i === 2 ? 1 : 0.65) * k, 600, "right");
      });
    }
    // rating
    const rp = win(s, 6.35, 6.75) * (1 - win(s, 7.15, 7.4)), pick = win(s, 6.75, 6.95);
    if (rp > 0.001) {
      const labels = ["Easy", "Just right", "Hard", "It hurt"], f = Math.max(14, S * 0.05), h = f * 2.6, gap = f * 0.6;
      ctx.font = `600 ${f}px ${FONT}`;
      const pads = labels.map((l) => ctx.measureText(l).width + f * 1.8), two = mobile || pads.reduce((a, b) => a + b, 0) + gap * 3 > S * 1.15;
      K.text("How did Lantern Lift feel?", cx, cy - (two ? h * 1.6 : h * 1.15), f * 1.3, FG, ease(rp * 2), 800, "center", true);
      labels.forEach((l, i) => {
        const k = ease((rp - i * 0.1) * 2.5); let x, y, w = pads[i];
        if (two) { w = S * 0.5; x = cx + (i % 2 ? gap / 2 : -w - gap / 2); y = cy + (i < 2 ? -h * 0.55 : h * 0.6); }
        else { const tot = pads.reduce((a, b) => a + b, 0) + gap * 3; x = cx - tot / 2 + pads.slice(0, i).reduce((a, b) => a + b, 0) + gap * i; y = cy; }
        const on = i === 1 && pick > 0, hurt = i === 3;
        K.rr(x, y - h / 2 + (1 - k) * 12, w, h, 8);
        if (on) { ctx.fillStyle = col(ACC, pick * k); ctx.fill(); }
        ctx.strokeStyle = col(hurt ? HURT : FG, (hurt ? 0.85 : 0.3) * k); ctx.lineWidth = 1.4; ctx.stroke();
        K.text(l, x + w / 2, y + (1 - k) * 12, f, on && pick > 0.5 ? BG : hurt ? HURT : FG, k, 600, "center");
      });
    }
    // done: today's list ticked, the plan as a calendar with the days done
    const dp = win(s, 7.45, 7.8);
    if (dp > 0.001) {
      const done = Math.round(win(s, 7.6, 8.2) * 12);
      K.grid(cx, cy, S * 0.86, dp, 1, (i) => (i < done ? { fill: FG, fillA: 0.92 } : i === 12 && done >= 12 ? { fill: ACC } : {}));
    }
  }

  // ---------------------------------------------------------------- the therapist's side
  const EXS = [["Lantern Lift", "Shoulder"], ["Wrist Bend", "Wrist"], ["Grip & Release", "Hand"], ["Seated March", "Hips and legs"]];
  function provider(ctx, K, s, W, H, box, mobile) {
    const { cx, cy, S } = box;
    const f = Math.max(13, S * 0.045);
    // 0. the portal: a new plan, start date on day 1
    const gridA = win(s, -1, 0) * (1 - win(s, 2.45, 2.75)) + win(s, 3.85, 4.15) * (1 - win(s, 6.6, 6.9));
    const filled = win(s, 1.2, 2.2); // exercises dropped into the days
    const sess = win(s, 4.3, 5.1);   // sessions coming back
    const days = Math.round(sess * 12);
    const flag = win(s, 5.6, 5.85);
    // where the plan sits: smaller and to one side while the exercise list or the sessions table is showing
    const listA = win(s, 0.95, 1.25) * (1 - win(s, 2.3, 2.6));
    const tabA = win(s, 4.35, 4.7) * (1 - win(s, 6.6, 6.9));
    let gcx = cx, gcy = cy + S * 0.04, gsc = 0.86;
    if (mobile) { gsc = lerp(gsc, 0.6, Math.max(listA, tabA)); gcy = lerp(gcy, cy + S * 0.3, Math.max(listA, tabA)); }
    else { gcx = lerp(cx, cx + S * 0.27, listA); gsc = lerp(gsc, 0.62, listA); gsc = lerp(gsc, 0.62, tabA); gcy = lerp(gcy, cy + S * 0.24, tabA); }
    const g = K.grid(gcx, gcy, S * gsc, Math.max(0.0001, gridA || (s < 0.05 ? 1 : 0)), 1, (i) => {
      const rest = i % 7 === 6, has = !rest && i / 30 < filled * 1.05;
      if (sess > 0 && i < days) {
        const missed = i === 6 ? false : i === 9; // one missed day among the done ones
        return missed ? { fill: "60,64,70", dots: 0 } : rest ? { mark: "Rest", dim: 0.7 } : { fill: FG, fillA: 0.92, flag: i === 11 && flag > 0.5 };
      }
      if (i === 0 && s < 1.2) return { stroke: ACC, mark: "Start" };
      return rest && filled > 0.2 ? { mark: "Rest", dim: 0.7 } : has ? { dots: 1 + (i % 3) } : {};
    });
    // the exercise list the days are filled from
    if (listA > 0.001 && g) {
      const rh = f * 2.6, w = mobile ? S * 0.9 : S * 0.46, x = mobile ? cx - w / 2 : cx - S * 0.62, y = mobile ? g.y0 - rh * 4.4 - S * 0.04 : cy - rh * 2;
      K.panel(x, y - rh * 0.2, w, rh * 4.4, listA, 8);
      EXS.forEach((e, i) => {
        const k = ease((listA - i * 0.08) * 2), ry = y + rh * (i + 0.5) + rh * 0.1;
        K.text(e[0], x + f, ry - f * 0.35, f, FG, k, 700); K.text(e[1], x + f, ry + f * 0.6, f * 0.8, FG, 0.6 * k);
        K.text("Add", x + w - f, ry, f * 0.85, ACC, k, 700, "right");
      });
      // one chip flies into the days as they fill
      const t = (filled * 5) % 1, tgt = g.boxes[Math.min(29, Math.floor(filled * 28))];
      if (filled > 0.02 && filled < 0.98 && tgt) {
        const sx = x + w * 0.5, sy = y + rh * 0.6, ex = tgt[0] + tgt[2] / 2, ey = tgt[1] + tgt[2] / 2;
        K.dot(lerp(sx, ex, ease(t)), lerp(sy, ey, ease(t)) - Math.sin(t * Math.PI) * S * 0.08, Math.max(4, S * 0.014), ACC, listA);
      }
    }
    // 2. one exercise's settings
    const setA = win(s, 2.6, 2.95) * (1 - win(s, 3.75, 4.05));
    if (setA > 0.001) {
      const w = Math.min(S * 1.0, W - 32), h = S * 0.78, x = cx - w / 2, y = cy - h / 2, a = ease(setA * 1.6), pad = S * 0.06;
      K.panel(x, y, w, h, a, 12);
      K.text("Lantern Lift", x + pad, y + pad + f * 0.4, f * 1.45, FG, a, 800, "left", true);
      K.text("Day 4 · Shoulder flexion", x + pad, y + pad + f * 1.9, f * 0.85, FG, 0.6 * a);
      // level: Easy / Medium / Hard
      const ly = y + h * 0.42, segW = (w - pad * 2) / 3, lvl = win(s, 3.05, 3.2) > 0.5 ? 1 : 0;
      K.text("Level", x + pad, ly - f * 1.3, f * 0.85, FG, 0.7 * a, 600);
      ["Easy", "Medium", "Hard"].forEach((l, i) => {
        K.rr(x + pad + i * segW + 3, ly - f * 0.9, segW - 6, f * 1.9, 6);
        if (i === lvl) { ctx.fillStyle = col(ACC, a); ctx.fill(); } else { ctx.strokeStyle = col(FG, 0.25 * a); ctx.lineWidth = 1; ctx.stroke(); }
        K.text(l, x + pad + i * segW + segW / 2, ly, f * 0.9, i === lvl ? BG : FG, a, 600, "center");
      });
      // reps and target
      const ry = y + h * 0.72, half = (w - pad * 2) / 2;
      const reps = 8 + Math.round(win(s, 3.2, 3.45) * 2), deg = 100 + Math.round(win(s, 3.3, 3.55) * 2) * 5;
      K.text("Reps", x + pad, ry - f * 1.3, f * 0.85, FG, 0.7 * a, 600);
      K.text(String(reps), x + pad, ry + f * 0.2, f * 1.6, FG, a, 800, "left", true);
      K.text("Target", x + pad + half, ry - f * 1.3, f * 0.85, FG, 0.7 * a, 600);
      K.text(`${deg}°`, x + pad + half, ry + f * 0.2, f * 1.6, ACC, a, 800, "left", true);
      K.text("Standing and balance: off", x + pad, y + h - pad * 0.7, f * 0.8, FG, 0.55 * a);
    }
    // 3. sessions come back: a short table under (or beside) the plan
    if (tabA > 0.001 && g) {
      const rows = [["Day 12", "Lantern Lift", "10/10", "14° to 108°", "Just right"], ["Day 12", "Wrist Bend", "10/10", "–", "Easy"], ["Day 11", "Grip & Release", "8/10", "–", "Hard"]];
      const w = mobile ? Math.min(W - 24, S * 1.05) : Math.min(S * 1.15, W * 0.52), rh = f * 2.3, x = cx - w / 2, y = g.y0 - rh * 3.3 - S * 0.04;
      const flagRow = flag;
      K.panel(x, y - rh * 0.25, w, rh * 3.5, tabA, 8);
      rows.forEach((r, i) => {
        const k = ease((sess - 0.2 - i * 0.18) * 3) * tabA, ry = y + rh * (i + 0.5);
        const hurtNow = i === 0 && flagRow > 0;
        const lab = hurtNow ? "It hurt" : r[4];
        K.text(r[0], x + f * 0.8, ry, f * 0.8, FG, 0.6 * k, 600);
        K.text(r[1], x + w * 0.2, ry, f * 0.9, FG, k, 700);
        if (!mobile) K.text(r[3] === "–" ? "" : r[3], x + w * 0.58, ry, f * 0.8, FG, 0.65 * k);
        K.text(r[2], x + w * (mobile ? 0.6 : 0.46), ry, f * 0.85, FG, 0.8 * k, 600);
        K.text(lab, x + w - f * 0.8, ry, f * 0.85, hurtNow ? HURT : FG, (hurtNow ? 1 : 0.7) * k, 700, "right");
        if (i < 2) K.line([[x + f * 0.6, ry + rh / 2], [x + w - f * 0.6, ry + rh / 2]], FG, 0.1 * k, 1);
      });
      // the alert
      if (flag > 0.001) {
        const ay = g.y0 + g.h + S * 0.04, ah = f * 2.4, aw = w;
        K.rr(x, ay, aw, ah, 8); ctx.fillStyle = col("70,36,30", 0.95 * flag * tabA); ctx.fill(); ctx.strokeStyle = col(HURT, 0.7 * flag * tabA); ctx.lineWidth = 1.2; ctx.stroke();
        K.text(mobile ? "Pain reported on day 12" : "Pain reported on day 12: Lantern Lift", x + f * 0.8, ay + ah / 2, f * 0.8, FG, flag * tabA, 600);
      }
    }
    // 4. change the plan: the days ahead move up a level; the shoulder figure, first to latest
    const adj = win(s, 6.75, 7.1);
    if (adj > 0.001) {
      const up = win(s, 7.3, 7.9);
      const g2 = K.grid(cx, cy + S * 0.1, S * 0.8, adj, 1, (i) => (i < 12 ? (i === 9 ? { fill: "60,64,70" } : i % 7 === 6 ? { mark: "Rest", dim: 0.7 } : { fill: FG, fillA: 0.92 }) : i % 7 === 6 ? { mark: "Rest", dim: 0.7 } : { mark: i - 12 < up * 18 ? "Med" : "Easy", stroke: i - 12 < up * 18 ? ACC : null }));
      if (g2) {
        const kw = g2.w / 2 - 6, ky = g2.y0 - S * 0.25, kh = S * 0.17;
        [["11/12", "Assigned days done"], ["96° → 118°", "Shoulder raise, first to latest"]].forEach((kp, i) => {
          const x = g2.x0 + i * (kw + 12);
          K.panel(x, ky, kw, kh, adj, 8);
          K.text(kp[0], x + f * 0.8, ky + kh * 0.38, f * 1.3, i ? ACC : FG, adj, 800, "left", true);
          K.text(kp[1], x + f * 0.8, ky + kh * 0.75, Math.max(11, f * 0.7), FG, 0.6 * adj);
        });
      }
    }
  }

  // ---------------------------------------------------------------- one story = one canvas and its captions
  function Story(sec) {
    const cv = sec.querySelector("canvas"), ctx = cv.getContext("2d"), K = kit(ctx);
    const caps = [...sec.querySelectorAll(".cap")].map((el) => ({ el, w: el.dataset.w.split(" ").map(Number) }));
    const draw = sec.dataset.story === "provider" ? provider : patient;
    let W = 0, H = 0, dpr = 1, mobile = false, capH = 0, target = 0, s = 0, dirty = true;
    const self = {
      size() {
        dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); mobile = W <= 820;
        capH = mobile ? Math.max(...caps.map((c) => c.el.offsetHeight)) : 0; dirty = true;
      },
      read() {
        const r = sec.getBoundingClientRect(), stage = sec.querySelector(".stage"), top = parseFloat(getComputedStyle(stage).top) || 0;
        target = clamp((top - r.top) / (stage.offsetHeight || 1), 0, 30);
      },
      visible() { const r = sec.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; },
      box() {
        if (mobile) { const room = Math.max(160, H - capH - Math.max(22, H * 0.04) - 20); const S = Math.min(W * 0.9, room * 0.9, H * 0.5); return { cx: W * 0.5, cy: 10 + room / 2, S }; }
        const S = Math.min(W * 0.46, H * 0.74); return { cx: W * 0.68, cy: H * 0.52, S };
      },
      tick(dt, time) {
        const prev = s;
        s = reduce ? target : target + (s - target) * Math.exp(-dt / 120);
        if (Math.abs(s - target) < 0.0005) s = target;
        const idle = !reduce && sec.dataset.story === "patient" && s < 1.1;
        const moving = sec.dataset.story === "patient" && s > 4 && s < 6.5;
        if (!dirty && !idle && !moving && s === prev) return;
        dirty = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        draw(ctx, K, s, W, H, self.box(), mobile, time);
        for (const c of caps) {
          const [a, b, o1, o2] = c.w, vin = a < 0 ? 1 : win(s, a, b), vout = 1 - win(s, o1, o2), v = vin * vout;
          const dy = (1 - vin) * 28 - (1 - vout) * 28;
          c.el.style.opacity = v.toFixed(3);
          c.el.style.transform = mobile ? `translateY(${dy.toFixed(1)}px)` : `translateY(calc(-50% + ${dy.toFixed(1)}px))`;
          c.el.inert = v < 0.5;
        }
      },
      dirty() { dirty = true; },
    };
    return self;
  }

  const stories = [...document.querySelectorAll(".story")].map(Story);
  if (!stories.length) return;
  document.documentElement.classList.add("story-js");
  const all = (fn) => stories.forEach((st) => st[fn]());
  addEventListener("scroll", () => all("read"), { passive: true });
  addEventListener("resize", () => { all("size"); all("read"); });
  all("size"); all("read");
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { all("size"); all("dirty"); });
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(64, now - last) : 16; last = now;
    for (const st of stories) if (st.visible()) st.tick(dt, now);
  }
  requestAnimationFrame(frame);
})();
