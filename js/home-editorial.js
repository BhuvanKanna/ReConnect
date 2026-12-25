// ReConnect home, "MotionSites" version (editorial, monochrome).
// The hero picture is the app's own exercise animation (RC.moveDemo from js/movedemo.js), cycling through a
// few exercises; the "Watch how" card names the one playing. The statement's words fill from grey to white
// as it scrolls through the screen. Numbers count up once when they come into view.
(() => {
  "use strict";
  const RC = window.RC || {}, D = RC.moveDemo;
  const $ = (id) => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- nav: a black pill slides to the hovered link
  const seg = document.querySelector(".seg"), slider = seg && seg.querySelector(".slider");
  const links = seg ? [...seg.querySelectorAll("a")] : [];
  const home = links[0];
  function slideTo(a) {
    if (!slider || !a) return;
    slider.style.width = a.offsetWidth + "px"; slider.style.transform = `translateX(${a.offsetLeft}px)`;
    links.forEach((l) => l.classList.toggle("lit", l === a));
  }
  links.forEach((a) => { a.addEventListener("mouseenter", () => slideTo(a)); a.addEventListener("focus", () => slideTo(a)); });
  if (seg) seg.addEventListener("mouseleave", () => slideTo(home));
  const settle = () => slideTo(home);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(settle); settle();
  addEventListener("resize", settle);

  // ---- hero animation
  const SHOW = [["lift", "Lantern Lift", "Shoulder flexion · arm raise"], ["sideraise", "Side Raise", "Shoulder abduction"], ["cupmouth", "Cup to Mouth", "Elbow flexion · drinking"], ["march", "Seated March", "Hip flexion · seated stepping"], ["reachturn", "Reach and Turn", "Reach, then turn the hand"]].filter((x) => D && D.has(x[0]));
  const svg = $("heroSvg");
  if (D && svg && SHOW.length) {
    let i = 0, t = reduce ? 1.6 : 0, last = 0, lastDraw = 0;
    const name = () => { const s = SHOW[i]; $("nowName").textContent = s[1]; $("nowCard").textContent = s[1]; $("nowMove").textContent = s[2]; };
    const draw = () => { svg.innerHTML = D.frame(SHOW[i][0], t, { device: "laptop" }).svg; $("nowBar").style.width = Math.min(100, (t / D.totalOf(SHOW[i][0])) * 100).toFixed(1) + "%"; };
    name(); draw();
    const io = new IntersectionObserver((en) => { vis = en[0].isIntersecting; if (vis && !reduce) requestAnimationFrame(loop); });
    let vis = true; io.observe(svg);
    function loop(now) {
      if (!vis || document.hidden) { last = 0; return; }
      requestAnimationFrame(loop);
      if (last) t += Math.min(0.1, (now - last) / 1000);
      last = now;
      const total = D.totalOf(SHOW[i][0]);
      if (t >= total) { t = 0; i = (i + 1) % SHOW.length; name(); }
      if (now - lastDraw < 33) return;
      lastDraw = now; draw();
    }
    if (!reduce) requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && vis && !reduce) { last = 0; requestAnimationFrame(loop); } });
  }

  // ---- small still frames for the exercises card
  const mini = $("mini");
  if (D && mini) {
    const ids = ["lift", "pour", "grip", "sit2stand", "key", "tap", "heelraise", "gate"].filter((id) => D.has(id));
    mini.innerHTML = ids.map((id) => `<svg viewBox="0 0 240 172" aria-hidden="true">${D.frame(id, D.totalOf(id) * 0.42, { device: "laptop" }).svg}</svg>`).join("");
  }

  // ---- load: title lines rise, the rest fades up
  if (!reduce) {
    document.querySelectorAll(".title .ln > span").forEach((el, k) => el.animate([{ transform: "translateY(105%)" }, { transform: "translateY(0)" }], { duration: 1000, delay: 120 + k * 110, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" }));
    document.querySelectorAll(".rise, .fig").forEach((el, k) => el.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 900, delay: 320 + k * 55, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" }));
  }

  // ---- counters
  const counts = [...document.querySelectorAll("[data-count]")];
  const cio = new IntersectionObserver((en) => en.forEach((e) => {
    if (!e.isIntersecting) return; cio.unobserve(e.target);
    const n = +e.target.dataset.count; if (reduce) return;
    const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 1400), v = Math.round(n * (1 - Math.pow(1 - k, 3))); e.target.textContent = v; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: 0.4 });
  counts.forEach((c) => cio.observe(c));

  // ---- statement: words fill grey to white in reading order as it scrolls through
  const fill = $("fill");
  if (fill) {
    const words = fill.textContent.trim().split(/\s+/);
    fill.innerHTML = words.map((w) => `<span class="w">${w.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</span>`).join(" ");
    const spans = [...fill.querySelectorAll(".w")];
    const paint = () => {
      const r = fill.getBoundingClientRect(), vh = innerHeight;
      const k = reduce ? 1 : Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
      const at = k * (spans.length + 3);
      spans.forEach((s, j) => { const a = Math.min(1, Math.max(0, (at - j) / 3)); s.style.color = `rgb(${Math.round(111 + (244 - 111) * a)},${Math.round(111 + (244 - 111) * a)},${Math.round(111 + (244 - 111) * a)})`; });
    };
    addEventListener("scroll", paint, { passive: true }); addEventListener("resize", paint); paint();
  }
})();
