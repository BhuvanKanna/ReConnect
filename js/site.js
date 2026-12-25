// The home page's scrollable demo (index.html, #demo). Five exercises sit in a column; a sticky stage beside
// them (above them on a phone) draws the exercise being read with the app's own "Watch how" animation
// (RC.moveDemo from js/movedemo.js, which needs js/guides.js and js/moveart.js). Scrolling through an
// exercise plays its animation from start to finish, so the reader sets the pace; the orange line under
// the picture shows how far through it they are. The tabs on the stage jump to an exercise.
// Reduced motion: each exercise shows one still picture, part way into the movement.
// Without this script (or if the demo scripts fail) the five exercises read as a plain list.
(() => {
"use strict";
const RC = (window.RC = window.RC || {});

function start() {
  const tour = document.querySelector(".tour");
  const D = RC.moveDemo;
  if (!tour || !D) return;
  const chapters = [...tour.querySelectorAll(".chapter")].filter((c) => D.has(c.dataset.id));
  if (!chapters.length) return;
  const stage = tour.querySelector(".tour-stage");
  const svg = tour.querySelector(".stage-svg");
  const step = tour.querySelector(".stage-step");
  const say = tour.querySelector(".stage-say");
  const bar = tour.querySelector(".stage-track i");
  const strip = tour.querySelector(".stage-tabs");
  const tabs = [...strip.querySelectorAll("a")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 900px)");
  const totals = chapters.map((c) => D.totalOf(c.dataset.id));
  tour.classList.add("tour-live");

  let active = -1, shown = -1, tNow = 0, tGoal = 0, raf = 0, inView = false, lastCap = "";

  // The line in the window that "reads": just under the stage on a phone, the middle of the window otherwise.
  const anchorY = () => (narrow.matches ? stage.getBoundingClientRect().bottom + 24 : innerHeight * 0.5);

  // Which exercise is being read, and how far through it (0 to 1).
  function measure() {
    const y = anchorY();
    let idx = 0, p = 0;
    for (let i = 0; i < chapters.length; i++) {
      const r = chapters[i].getBoundingClientRect();
      if (r.top <= y) { idx = i; p = Math.min(1, Math.max(0, (y - r.top) / Math.max(1, r.height))); }
    }
    if (chapters[0].getBoundingClientRect().top > y) p = 0;
    return { idx, p };
  }

  function setActive(i) {
    if (i === active) return;
    active = i;
    chapters.forEach((c, k) => c.classList.toggle("on", k === i));
    tabs.forEach((a, k) => a.setAttribute("aria-current", k === i ? "true" : "false"));
    const tab = tabs[i];
    if (tab && strip.scrollWidth > strip.clientWidth) {
      const left = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
      strip.scrollTo({ left: Math.max(0, left), behavior: reduce.matches ? "auto" : "smooth" });
    }
    const lb = D.label(chapters[i].dataset.id, "right");
    say.innerHTML = lb ? `<b>${RC.esc(lb.part)}:</b> ${RC.esc(lb.say)}` : "";
  }

  function draw() {
    const id = chapters[active].dataset.id;
    const f = D.frame(id, tNow, { side: "right", device: "laptop" });
    svg.innerHTML = f.svg;
    const cap = (f.clips > 1 ? `${f.clip + 1} of ${f.clips}: ` : "") + (f.cap || "");
    if (cap !== lastCap) { step.textContent = cap; lastCap = cap; }
    if (shown !== active) {
      // A new exercise: a short blur bridges the two pictures instead of a hard swap.
      if (shown !== -1 && !reduce.matches && svg.animate) {
        svg.animate([{ opacity: 0.35, filter: "blur(3px)" }, { opacity: 1, filter: "blur(0px)" }], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
      }
      shown = active;
    }
  }

  function tick() {
    raf = 0;
    const { idx, p } = measure();
    const changed = idx !== active;
    setActive(idx);
    const total = totals[idx];
    bar.style.transform = `scaleX(${p.toFixed(4)})`;
    tGoal = reduce.matches ? Math.min(total * 0.4, 2.2) : p * total * 0.999;
    // Glide toward the scroll position rather than jumping with every wheel step.
    if (changed || reduce.matches) tNow = tGoal;
    else tNow += (tGoal - tNow) * 0.22;
    if (Math.abs(tGoal - tNow) < 0.004) tNow = tGoal;
    draw();
    if (inView && tNow !== tGoal) raf = requestAnimationFrame(tick);
  }
  const ask = () => { if (!raf) raf = requestAnimationFrame(tick); };

  new IntersectionObserver((es) => { inView = es.some((e) => e.isIntersecting); if (inView) ask(); }, { rootMargin: "100px 0px" }).observe(tour);
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  reduce.addEventListener && reduce.addEventListener("change", ask);

  // A tab brings its exercise to the reading line, at the start of its movement.
  tabs.forEach((a, k) => a.addEventListener("click", (e) => {
    const c = chapters[k];
    if (!c) return;
    e.preventDefault();
    const top = scrollY + c.getBoundingClientRect().top - anchorY() + 2;
    scrollTo({ top, behavior: reduce.matches ? "auto" : "smooth" });
    history.replaceState(null, "", "#" + c.id);
  }));

  setActive(0);
  tick();
}

// Loaded last (defer keeps the order), so the demo scripts above have already run.
start();
})();
