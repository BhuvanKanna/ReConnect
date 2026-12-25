// ReConnect home, "Cinematic scroll" version.
// The story section is a tall track with a sticky stage. Scroll sets one value, s (screens scrolled into the
// track), eased each frame. The canvas scene and every caption read that same s, so scrolling back up plays
// it all in reverse. The scene is drawn in code: a seated figure seen from the side (the way the camera sees
// it), the 30-day plan, today's list, a rep being measured, the rating and the therapist's review.
(() => {
  "use strict";
  const story = document.getElementById("story");
  const cv = document.getElementById("scene");
  if (!story || !cv) return;
  const ctx = cv.getContext("2d");
  const caps = [...story.querySelectorAll(".cap")].map((el) => ({ el, w: el.dataset.w.split(" ").map(Number) }));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const FG = "241,236,228", ACC = "255,122,69";
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const sm = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const win = (s, a, b) => sm((s - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);

  let W = 0, H = 0, dpr = 1, mobile = false, capH = 0;
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    mobile = W <= 820;
    capH = mobile ? Math.max(...caps.map((c) => c.el.offsetHeight)) : 0;
    dirty = true;
  }

  // scroll position in screens, eased
  let target = 0, s = 0, last = 0, dirty = true;
  function readScroll() {
    const r = story.getBoundingClientRect();
    target = clamp(-r.top / window.innerHeight, 0, 20);
  }

  const col = (rgb, a) => `rgba(${rgb},${clamp(a)})`;
  function line(pts, rgb, a, w) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = col(rgb, a); ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
  }
  function dot(x, y, r, rgb, a) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col(rgb, a); ctx.fill(); }
  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function text(str, x, y, px, rgb, a, weight = 500, align = "left", fam = "Atkinson Hyperlegible Next") {
    ctx.font = `${weight} ${px}px "${fam}", system-ui, sans-serif`; ctx.textAlign = align; ctx.textBaseline = "middle";
    ctx.fillStyle = col(rgb, a); ctx.fillText(str, x, y);
  }

  // The scene's box: right of the captions on a wide screen, above them on a phone.
  function box() {
    if (mobile) {
      // the space between the top bar and the tallest caption
      const capTop = H - capH - Math.max(22, H * 0.04), room = Math.max(160, capTop - 84);
      const S = Math.min(W * 0.9, room * 0.92, H * 0.46);
      return { cx: W * 0.5, cy: 76 + room / 2, S };
    }
    const S = Math.min(W * 0.46, H * 0.74); return { cx: W * 0.68, cy: H * 0.52, S };
  }

  // Seated figure, side view, facing right. a = shoulder angle from straight down (radians).
  function figure(cx, cy, S, alpha, a, opts = {}) {
    if (alpha <= 0.001) return;
    const k = S / 260;
    const P = (x, y) => [cx + x * k, cy + y * k];
    const hip = P(-30, 40), sh = P(-30, -44), neck = P(-27, -54), head = P(-22, -74), knee = P(28, 42), ankle = P(30, 104), toe = P(48, 106);
    const upper = 44 * k, fore = 42 * k;
    const dir = [Math.sin(a), Math.cos(a)];
    const elbow = [sh[0] + dir[0] * upper, sh[1] + dir[1] * upper], hand = [elbow[0] + dir[0] * fore, elbow[1] + dir[1] * fore];
    // chair
    line([P(-52, 46), P(36, 46)], FG, 0.14 * alpha, 2 * k);
    line([P(-52, 46), P(-56, -34)], FG, 0.14 * alpha, 2 * k);
    line([P(-50, 46), P(-50, 108)], FG, 0.1 * alpha, 2 * k);
    line([P(30, 46), P(30, 108)], FG, 0.1 * alpha, 2 * k);
    line([P(-90, 110), P(90, 110)], FG, 0.08 * alpha, 1.5 * k);
    // body
    const bw = 3.2 * k;
    line([hip, sh, neck], FG, 0.85 * alpha, bw);
    line([hip, knee, ankle, toe], FG, 0.85 * alpha, bw);
    ctx.beginPath(); ctx.arc(head[0], head[1], 15 * k, 0, Math.PI * 2); ctx.strokeStyle = col(FG, 0.85 * alpha); ctx.lineWidth = bw; ctx.stroke();
    // the far arm rests
    line([sh, P(-24, -4), P(-6, 22)], FG, 0.22 * alpha, bw);
    // angle arc
    if (opts.arc > 0) {
      const r = 34 * k;
      ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.arc(sh[0], sh[1], r, Math.PI / 2 - a, Math.PI / 2); ctx.closePath();
      ctx.fillStyle = col(ACC, 0.16 * opts.arc * alpha); ctx.fill();
      ctx.beginPath(); ctx.arc(sh[0], sh[1], r, Math.PI / 2 - a, Math.PI / 2);
      ctx.strokeStyle = col(ACC, 0.9 * opts.arc * alpha); ctx.lineWidth = 2 * k; ctx.stroke();
      line([sh, [sh[0], sh[1] + upper + fore]], ACC, 0.35 * opts.arc * alpha, 1.5 * k);
    }
    // the working arm
    line([sh, elbow, hand], opts.arc > 0 ? ACC : FG, alpha, bw * 1.15);
    // joints, the way pose tracking marks them
    for (const p of [sh, elbow, hand, hip, knee, ankle]) dot(p[0], p[1], 3.6 * k, FG, 0.9 * alpha);
    if (opts.arc > 0) {
      ctx.save(); ctx.shadowColor = col(ACC, 0.7); ctx.shadowBlur = 14 * k;
      dot(sh[0], sh[1], 6 * k, ACC, opts.arc * alpha); ctx.restore();
      const deg = Math.round((a * 180) / Math.PI);
      const lx = sh[0] + 54 * k, ly = sh[1] - 52 * k;
      text(`${deg}°`, lx, ly, Math.round(30 * k), ACC, opts.arc * alpha, 400, "left", "Instrument Serif");
      text("Shoulder", lx, ly + 22 * k, Math.max(12, Math.round(12 * k)), FG, 0.6 * opts.arc * alpha, 500);
      if (opts.rep != null) text(`Rep ${opts.rep} of 10`, P(-150, -118)[0], P(-150, -118)[1], Math.max(13, Math.round(14 * k)), FG, 0.75 * opts.arc * alpha, 600);
    }
  }

  // The 30-day plan as a grid. form 0..1 gathers the cells, today 0..1 lights day 4, done = days ticked.
  const scatter = Array.from({ length: 30 }, (_, i) => {
    const r = Math.sin(i * 91.7) * 43758.5453; const f = r - Math.floor(r);
    const r2 = Math.sin(i * 12.9 + 4) * 24634.6345; const g = r2 - Math.floor(r2);
    return [(f - 0.5) * 2.4, (g - 0.5) * 1.8];
  });
  function grid(cx, cy, S, alpha, form, todayAt, today, done, dim) {
    if (alpha <= 0.001) return;
    const cols = 6, rows = 5, c = (S * 0.9) / cols, gap = c * 0.14, cw = c - gap;
    const x0 = cx - (cols * c) / 2, y0 = cy - (rows * c) / 2;
    for (let i = 0; i < 30; i++) {
      const gx = x0 + (i % cols) * c + gap / 2, gy = y0 + Math.floor(i / cols) * c + gap / 2;
      const k = ease(form * 1.5 - i * 0.017);
      const x = lerp(cx + scatter[i][0] * S * 0.5, gx, k), y = lerp(cy + scatter[i][1] * S * 0.5, gy, k);
      const isToday = i === todayAt, isDone = i < done;
      let a = alpha * k * (isToday ? 1 : 1 - dim * 0.82);
      rrect(x, y, cw, cw, cw * 0.16);
      if (isToday && today > 0) { ctx.fillStyle = col(ACC, today * a); ctx.fill(); }
      else if (isDone) { ctx.fillStyle = col(FG, 0.9 * a); ctx.fill(); }
      ctx.strokeStyle = col(FG, 0.32 * a); ctx.lineWidth = 1.2; ctx.stroke();
      const ink = (isToday && today > 0.5) || isDone ? "17,16,14" : FG;
      text(String(i + 1), x + cw * 0.14, y + cw * 0.24, Math.max(10, Math.round(cw * 0.22)), ink, (isDone || isToday ? 0.9 : 0.55) * a, 600);
    }
    return { x0, y0, c, cols };
  }

  const LIST = [["Lantern Lift", "Shoulder flexion", "Just right"], ["Wrist Bend", "Wrist flexion and extension", "Easy"], ["Grip & Release", "Whole-hand grasp", "10 reps"], ["Quick Looks", "Eye movements", "Level 1"]];
  function list(cx, cy, S, p) {
    if (p <= 0.001) return;
    const w = S * 0.98, rh = S * 0.15, h = rh * 4 + S * 0.2, x = cx - w / 2, y = cy - h / 2;
    rrect(x, y, w, h, S * 0.03); ctx.fillStyle = col("26,24,21", 0.96 * ease(p * 2)); ctx.fill();
    ctx.strokeStyle = col(FG, 0.16 * ease(p * 2)); ctx.lineWidth = 1; ctx.stroke();
    const f = Math.max(13, Math.round(S * 0.045));
    text("Today", x + S * 0.05, y + S * 0.09, Math.round(f * 1.25), FG, ease(p * 2), 700);
    text("2 of 4 done", x + w - S * 0.05, y + S * 0.09, f * 0.85, FG, 0.6 * ease(p * 2), 500, "right");
    LIST.forEach((r, i) => {
      const k = ease((p - 0.2 - i * 0.12) * 3);
      const ry = y + S * 0.18 + i * rh + rh / 2 + (1 - k) * 10;
      line([[x + S * 0.05, ry - rh / 2], [x + w - S * 0.05, ry - rh / 2]], FG, 0.12 * k, 1);
      const doneRow = i < 2, next = i === 2;
      ctx.beginPath(); ctx.arc(x + S * 0.08, ry, S * 0.022, 0, Math.PI * 2);
      if (doneRow) { ctx.fillStyle = col(FG, 0.9 * k); ctx.fill(); } else { ctx.strokeStyle = col(next ? ACC : FG, (next ? 1 : 0.4) * k); ctx.lineWidth = 1.6; ctx.stroke(); }
      text(r[0], x + S * 0.14, ry - f * 0.42, f, FG, k, 700);
      text(r[1], x + S * 0.14, ry + f * 0.62, f * 0.82, FG, 0.55 * k, 500);
      text(r[2], x + w - S * 0.05, ry, f * 0.85, next ? ACC : FG, (next ? 1 : 0.6) * k, 600, "right");
    });
  }

  function chips(cx, cy, S, p, pick) {
    if (p <= 0.001) return;
    const labels = ["Easy", "Just right", "Hard", "It hurt"], f = Math.max(14, Math.round(S * 0.05));
    ctx.font = `600 ${f}px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
    const pads = labels.map((l) => ctx.measureText(l).width + f * 1.8), gap = f * 0.6;
    const two = mobile || pads.reduce((a, b) => a + b, 0) + gap * 3 > S * 1.15;
    const h = f * 2.6;
    text("How did Lantern Lift feel?", cx, cy - (two ? h * 1.6 : h * 1.15), Math.round(f * 1.5), FG, ease(p * 2), 400, "center", "Instrument Serif");
    labels.forEach((l, i) => {
      const k = ease((p - i * 0.1) * 2.5);
      let x, y;
      if (two) { const rw = Math.max(pads[i - (i % 2)], pads[i - (i % 2) + 1]) ; const w2 = (S * 0.5); x = cx + (i % 2 ? gap / 2 : -w2 - gap / 2); y = cy + (i < 2 ? -h * 0.55 : h * 0.6); pads[i] = w2; }
      else { const tot = pads.reduce((a, b) => a + b, 0) + gap * 3; x = cx - tot / 2 + pads.slice(0, i).reduce((a, b) => a + b, 0) + gap * i; y = cy; }
      const on = i === 1 && pick > 0, hurt = i === 3;
      rrect(x, y - h / 2 + (1 - k) * 12, pads[i], h, h / 2);
      if (on) { ctx.fillStyle = col(FG, pick * k); ctx.fill(); }
      ctx.strokeStyle = col(hurt ? ACC : FG, (hurt ? 0.8 : 0.3) * k); ctx.lineWidth = 1.4; ctx.stroke();
      text(l, x + pads[i] / 2, y + (1 - k) * 12, f, on && pick > 0.5 ? "17,16,14" : hurt ? ACC : FG, k, 600, "center");
    });
  }

  // A line of the highest shoulder angle each day, over the days done (illustration, made-up values).
  const trend = [0.42, 0.46, 0.45, 0.52, 0.55, 0.53, 0.6, 0.63, 0.62, 0.68, 0.7, 0.74];
  function chart(g, S, p) {
    if (!g || p <= 0.001) return;
    const top = g.y0 - S * 0.07, span = S * 0.26;
    const pts = trend.map((v, i) => [g.x0 + (i + 0.5) * (g.c * g.cols) / 12, top - (v - 0.4) / 0.36 * span]);
    line([[g.x0, top + 4], [g.x0 + g.c * g.cols, top + 4]], FG, 0.18 * ease(p * 3), 1);
    const n = Math.max(2, Math.ceil(p * trend.length));
    const sub = pts.slice(0, n);
    const lastK = p * trend.length - (n - 1);
    if (n < pts.length && n > 1) sub[n - 1] = [lerp(pts[n - 2][0], pts[n - 1][0], clamp(lastK)), lerp(pts[n - 2][1], pts[n - 1][1], clamp(lastK))];
    line(sub, ACC, 0.95, 2.2);
    sub.forEach((q, i) => i < n - 1 && dot(q[0], q[1], 3, ACC, 0.9));
    text("Highest shoulder angle, each day", g.x0, top - span - S * 0.07, Math.max(13, Math.round(S * 0.04)), FG, 0.65 * ease(p * 3), 500);
  }

  function draw(time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const { cx, cy, S } = box();

    // 1. hero: the figure at rest
    const sway = reduce ? 0 : Math.sin(time / 900) * 0.05;
    const heroA = 1 - win(s, 0.6, 1.1);
    // 4. camera scene: the figure comes back and lifts its arm three times
    const camIn = win(s, 4.2, 4.6) * (1 - win(s, 6.15, 6.45));
    const reps = clamp((s - 4.65) / (5.95 - 4.65)) * 3;
    const lift = (145 * Math.PI) / 180 * (0.5 - 0.5 * Math.cos(Math.PI * 2 * reps));
    const figA = Math.max(heroA, camIn);
    const ang = camIn > 0.01 ? lerp(0.14 + sway, lift + 0.14, win(s, 4.5, 4.7)) : 0.14 + sway;
    const fs = mobile ? S * 0.95 : S;
    figure(cx, cy, fs, figA, ang, { arc: camIn * win(s, 4.5, 4.75), rep: Math.min(3, Math.floor(reps + 0.0001)) + (reps >= 3 ? 0 : 1) });

    // 2-3. the plan, then today
    const planIn = win(s, 1.0, 1.6), planOut = 1 - win(s, 2.9, 3.3);
    const todayP = win(s, 2.65, 2.95);
    const gScale = lerp(1, 0.86, todayP);
    grid(cx, cy, S * gScale, planIn * planOut, win(s, 0.95, 1.9), 3, todayP, 0, todayP);
    list(cx, cy, S, win(s, 2.9, 3.6) * (1 - win(s, 3.95, 4.3)));

    // 5. the rating
    chips(cx, cy, S, win(s, 6.35, 6.75) * (1 - win(s, 7.15, 7.4)), win(s, 6.75, 6.95));

    // 6. the review: days done fill in, the trend line draws
    const revIn = win(s, 7.35, 7.7), revOut = 1 - win(s, 8.55, 8.9);
    const done = Math.round(win(s, 7.5, 8.0) * 12);
    const gy = cy + S * 0.2;
    const g = grid(cx, gy, S * 0.74, revIn * revOut, 1, 12, done >= 12 ? 1 : 0, done, 0);
    chart(g, S, win(s, 7.75, 8.35) * revOut);

    // 7. the end: the figure, arm raised, small and quiet
    const endA = win(s, 8.75, 9.1);
    figure(cx, cy, S * 0.8, endA * 0.9, (145 * Math.PI) / 180, { arc: endA });

    // captions
    for (const c of caps) {
      const [a, b, o1, o2] = c.w;
      const vin = a < 0 ? 1 : win(s, a, b), vout = 1 - win(s, o1, o2);
      const v = vin * vout;
      c.el.style.opacity = v.toFixed(3);
      const dy = (1 - vin) * 28 - (1 - vout) * 28;
      c.el.style.transform = mobile ? `translateY(${dy.toFixed(1)}px)` : `translateY(calc(-50% + ${dy.toFixed(1)}px))`;
      c.el.classList.toggle("on", v > 0.5);
      c.el.inert = v < 0.5;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(64, now - last) : 16; last = now;
    const prev = s;
    s = reduce ? target : target + (s - target) * Math.exp(-dt / 120);
    if (Math.abs(s - target) < 0.0005) s = target;
    const idle = !reduce && s < 1.1; // the hero figure breathes a little
    if (!dirty && !idle && s === prev && !(s > 4 && s < 6.5)) return;
    dirty = false;
    draw(now);
  }

  addEventListener("scroll", readScroll, { passive: true });
  addEventListener("resize", () => { size(); readScroll(); });
  size(); readScroll(); s = target;
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { dirty = true; });
  requestAnimationFrame(frame);
})();
