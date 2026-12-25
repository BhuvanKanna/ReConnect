// Patient home: the Today goals bar (what the provider assigned for today, and the next one to do),
// today's assigned exercises below it (a patient can open only these, in any order), and a light
// "My progress" panel. Demo mode (RC.demoMode, from "Try the demo" on the sign-in screen) shows the full
// library instead, with nothing saved.
(() => {
"use strict";
const RC = window.RC;
const { $, esc } = RC;
const P = RC.plan;
const BRAIN = new Set(["scanning", "attention", "memory", "reasoning", "language"]);
const ICON = {
  move: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="13" height="11" rx="2.5"/><path d="M16 11l5-3v9l-5-3z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  touch: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 4.5a7.5 7.5 0 0 1 7.5 7.5M4.5 12A7.5 7.5 0 0 1 12 4.5"/></svg>',
  guided: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2.5h4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};
// Phone pairing is off (js/app.js), so movement exercises are labelled by the movement, not the phone.
const CONTROL = { tilt: ["move", "Movement"], accel: ["move", "Movement"], touch: ["touch", "Touch"], guided: ["guided", "Follow along"] };
const controlOf = (d) => (d.camera ? ["camera", "Camera"] : CONTROL[d.control] || CONTROL.tilt);
// "How you play" filter: Movement covers both tilt and acceleration exercises.
const KINDS = [["motion", "Movement"], ["touch", "Touch"], ["guided", "Follow along"]];
const kindOf = (d) => (d.control === "touch" ? "touch" : d.control === "guided" ? "guided" : "motion");
let filter = "all", kind = "all", query = "";
// Search: every word typed must appear in the exercise's name, movement, description or area (any order).
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ");
const hay = new Map();
// The pre-exercise instructions (js/guides.js) count too, without their <b> marks.
const guideText = (d) => { const g = RC.GUIDES && RC.GUIDES[d.id]; return g ? [g.goal, ...(g.steps || [])].join(" ").replace(/<[^>]+>/g, "").replace(/\{side\} /g, "") : ""; };
const matches = (d) => {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  if (!hay.has(d.id)) { const sec = (RC.SECTIONS.find(([id]) => id === d.section) || [])[1]; hay.set(d.id, " " + norm([d.name, d.movement, d.desc, sec, guideText(d)].join(" "))); }
  const h = hay.get(d.id);
  return words.every((w) => h.includes(" " + w) || (w.length > 2 && h.includes(w)));
};
// What the bar showed last time, so changes since then can animate (and nothing else does).
let prev = { who: null, done: [], pct: 0, state: null };

const db = () => RC.db;

// Demo mode: no account, every exercise open, nothing saved. Kept for this tab only (sessionStorage), so a
// reload stays in the demo; it never applies while someone is signed in.
const DEMO_KEY = "mend.demoMode";
let demoFlag = false;
try { demoFlag = sessionStorage.getItem(DEMO_KEY) === "1"; } catch (_) {}
const setDemo = (on) => { demoFlag = on; try { if (on) sessionStorage.setItem(DEMO_KEY, "1"); else sessionStorage.removeItem(DEMO_KEY); } catch (_) {} };
RC.demoMode = {
  active: () => demoFlag && !(RC.db && RC.db.role()),
  start() { setDemo(true); RC.goHome(); },
  stop() { setDemo(false); RC.goHome(); },
  clear() { setDemo(false); },
};
const demo = () => RC.demoMode.active();
function patient() { const d = db(), id = d.activePatientId(); return d.patients().find((p) => p.id === id) || { id, name: "", enabled: {} }; }
function todayState() {
  const d = db(), pt = patient(), key = P.dateKey(new Date()), pl = d.plan(pt.id);
  const todays = d.sessions(pt.id).filter((s) => P.sessionDay(s) === key);
  const t = P.today(pl, key, todays);
  const items = t.items.map((it) => Object.assign({}, it, { def: RC.exercise(it.exerciseId) }));
  items.forEach((i) => { i.locked = !!i.def && isLocked(i.def, pt); });
  return { pt, key, pl, todays, t, items, next: items.find((i) => !i.done && i.def && !i.locked) || null };
}
function isLocked(def, pt) { return !demo() && !!def.safety && !(pt.enabled || {})[def.id]; }
function itemDetail(it) {
  const bits = [];
  if (it.reps) bits.push(`${it.reps} reps`);
  if (it.durationS) bits.push(RC.fmtTime(it.durationS));
  if (it.deg > 0 && it.def && it.def.levelDeg) bits.push(`${it.deg}${it.def.camUnit || "°"} ${it.def.camLabel}`);
  else if (it.level) bits.push(`level ${it.level}`);
  return bits.join(" · ");
}
function dayLabel(pl, key) {
  const i = P.dayIndex(pl, key);
  if (i >= 0) return `Day ${i + 1} of ${pl.days.length}`;
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

function renderBar(S) {
  const { pt, key, pl, t, items, next } = S;
  const first = (pt.name || "").split(" ")[0] || "there";
  const pct = t.total ? t.doneCount / t.total : 0;
  const copy = {
    progress: next ? [`Next up: ${next.def.name}`, `${t.doneCount} of ${t.total} done today${itemDetail(next) ? " · " + itemDetail(next) : ""}`] : ["Today's plan", "The remaining exercises aren't available in this version."],
    done: ["That's today's plan, done.", `Nice work, ${first}. You can replay today's exercises as extra practice, and your therapist will see it.`],
    rest: ["Rest day", "Nothing is assigned today. Enjoy the break."],
    none: ["No plan for today", "Your therapist hasn't set exercises for today yet."],
  }[t.state];
  const C = 2 * Math.PI * 26, who = `${pt.id}|${key}`, same = prev.who === who;
  const justDone = items.map((i, k) => same && i.done && !prev.done[k]);
  const celebrate = same && t.state === "done" && prev.state !== "done";
  const fromPct = same ? prev.pct : pct;
  prev = { who, done: items.map((i) => i.done), pct, state: t.state };
  const ring = t.state === "done"
    ? `<span class="ring-done">${ICON.check}</span>`
    : `<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-track" cx="32" cy="32" r="26"/><circle class="ring-fill" cx="32" cy="32" r="26" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - fromPct)}"/></svg><span class="ring-num num">${t.total ? `${t.doneCount}/${t.total}` : "–"}</span>`;
  $("todayWrap").innerHTML = `
    <section id="todayBar" class="todaybar${celebrate ? " celebrate" : ""}" data-state="${t.state}" aria-live="polite">
      <div class="ring" id="todayRing" role="img" aria-label="${t.doneCount} of ${t.total} assigned exercises done">${ring}</div>
      <div class="tb-main">
        <p class="tb-hi">Hi ${esc(first)} · <span id="todayDay">${esc(dayLabel(pl, key))}</span></p>
        <h2>${esc(copy[0])}</h2>
        <p class="tb-sub">${esc(copy[1])}</p>
        ${items.length ? `<ol id="todaySteps" class="tb-steps">${items.map((i, k) => `<li data-done="${i.done}" class="${i === next ? "next" : ""}${i.def ? "" : " na"}${justDone[k] ? " just" : ""}">${i.done ? ICON.check : ""}<span>${!i.def ? "Not available in this version" : i.locked ? `${esc(i.def.name)} (turned off by your therapist)` : esc(i.def.name)}</span></li>`).join("")}</ol>` : ""}
      </div>
      ${next ? `<button class="btn tb-go" id="todayStart">Start ${esc(next.def.name)}</button>` : ""}
    </section>`;
  if (next) $("todayStart").onclick = () => RC.openActivity(next.def, { item: next });
  // Let the ring move from where it was to the new value.
  const fill = $("todayWrap").querySelector(".ring-fill");
  if (fill && fromPct !== pct) requestAnimationFrame(() => requestAnimationFrame(() => fill.setAttribute("stroke-dashoffset", String(C * (1 - pct)))));
}

function renderLibrary(S) {
  const { pt, items } = S;
  const todayIds = new Map(items.map((i) => [i.exerciseId, i.done]));
  const sections = RC.SECTIONS.filter(([id]) => RC.EXERCISES.some((d) => d.section === id));
  if (filter !== "all" && !sections.some(([id]) => id === filter)) filter = "all";
  // Area filter first (for the counts), then how-you-play.
  const shown = RC.EXERCISES.filter((d) => (filter === "all" || d.section === filter) && matches(d));
  const groups = sections.filter(([id]) => filter === "all" || filter === id)
    .map(([id, name]) => [id, name, shown.filter((d) => d.section === id && (kind === "all" || kindOf(d) === kind))]).filter((g) => g[2].length);
  const tile = (d) => {
    const [icon, label] = controlOf(d), locked = isLocked(d, pt);
    const tag = todayIds.has(d.id) ? `<span class="tile-tag${todayIds.get(d.id) ? " done" : ""}">${todayIds.get(d.id) ? "✓ Today" : "Today"}</span>` : "";
    return `<button class="tile${BRAIN.has(d.section) ? " brain" : ""}" data-id="${esc(d.id)}" aria-disabled="${locked}">
      <span class="tile-art">${RC.kit.art(d.id) || `<canvas data-glyph="${esc(d.id)}"></canvas>`}</span>
      <span class="tile-name">${esc(d.name)}</span>
      <span class="tile-part">${RC.partTag(d.id)}<span class="tile-med">${esc(RC.medName(d))}</span></span>
      <span class="tile-meta">${locked ? "Your therapist turns this on" : `${ICON[icon]}${label}`}</span>${tag}</button>`;
  };
  // The search box is built once and kept, so typing never loses focus when the list below re-renders.
  if (!$("libSearch")) {
    $("library").innerHTML = `<div class="libtop"><h2>All exercises <span class="demo-tag">Demo</span></h2>
      <div class="libsearch" role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input type="search" id="libSearch" placeholder="Search exercises, like “wrist” or “memory”" aria-label="Search exercises" autocomplete="off" spellcheck="false">
        <button type="button" id="libClear" aria-label="Clear search" hidden>×</button></div></div>
      <div id="libBody" class="library"></div>`;
  }
  $("libClear").hidden = !query;
  const filtered = filter !== "all" || kind !== "all";
  $("libBody").innerHTML = `
    <div class="libhead">
      <div class="libtabs" id="libTabs" role="group" aria-label="Filter exercises by area">
        <button data-section="all" aria-pressed="${filter === "all"}">All ${RC.EXERCISES.length}</button>
        ${sections.map(([id, name]) => `<button data-section="${id}" aria-pressed="${filter === id}">${esc(name)}</button>`).join("")}
      </div>
      <div class="libtabs kinds" id="kindTabs" role="group" aria-label="Filter exercises by how you play">
        <span class="kinds-label">How you play</span>
        <button data-kind="all" aria-pressed="${kind === "all"}">Any</button>
        ${KINDS.map(([id, name]) => { const n = shown.filter((d) => kindOf(d) === id).length; return `<button data-kind="${id}" aria-pressed="${kind === id}"${n || kind === id ? "" : " disabled"}>${ICON[CONTROL[id === "motion" ? "tilt" : id][0]]}${esc(name)} <span class="num">${n}</span></button>`; }).join("")}
      </div>${query && groups.length ? `<p class="muted libcount" aria-live="polite">${groups.reduce((n, g) => n + g[2].length, 0)} found</p>` : ""}</div>
    ${groups.length ? groups.map(([id, name, list]) => `
      <section class="libsec"><h3>${esc(name)}</h3>
        <div class="tiles">${list.map(tile).join("")}</div></section>`).join("") : `<div class="libempty"><p class="muted">${query ? `No exercises match “${esc(query.trim())}”${filtered ? " with these filters" : ""}.` : "No exercises match. Try another filter."}</p>
        ${query && filtered ? `<button class="btn alt" id="libAll">Search all exercises</button>` : query ? `<button class="btn alt" id="libReset">Clear search</button>` : ""}</div>`}`;
  RC.drawGlyphs && RC.drawGlyphs();
}

// Today's assigned exercises only: the patient picks the order; each shows the body part it works.
function renderToday(S) {
  const { t, items } = S;
  const tile = (it) => {
    const d = it.def;
    if (!d) return `<div class="tile na" aria-disabled="true"><span class="tile-name">Not available in this version</span></div>`;
    const [icon, label] = controlOf(d), locked = it.locked;
    return `<button class="tile today-tile${BRAIN.has(d.section) ? " brain" : ""}${it.done ? " is-done" : ""}" data-id="${esc(d.id)}" aria-disabled="${locked}">
      <span class="tile-art">${RC.kit.art(d.id) || `<canvas data-glyph="${esc(d.id)}"></canvas>`}</span>
      <span class="tile-name">${esc(d.name)}</span>
      <span class="tile-part">${RC.partTag(d.id)}<span class="tile-med">${esc(RC.medName(d))}</span></span>
      <span class="tile-meta">${locked ? "Turned off by your therapist" : `${ICON[icon]}${label}${itemDetail(it) ? " · " + esc(itemDetail(it)) : ""}`}</span>
      <span class="tile-tag${it.done ? " done" : ""}">${it.done ? "✓ Done" : "To do"}</span></button>`;
  };
  const empty = { rest: "Rest day: nothing to do today.", none: "Your therapist hasn't set exercises for today yet. Check back later." }[t.state];
  $("library").innerHTML = `<div class="libtop"><h2>Today's exercises</h2></div>
    ${items.length ? `<p class="muted">Do them in any order. Today is done when every one has a tick.</p><div class="tiles" id="todayTiles">${items.map(tile).join("")}</div>`
      : `<div class="libempty"><p class="muted">${esc(empty || "")}</p></div>`}`;
  RC.drawGlyphs && RC.drawGlyphs();
}
function renderDemoBar() {
  prev = { who: null, done: [], pct: 0, state: null };
  $("todayWrap").innerHTML = `<section id="demoBar" class="todaybar demobar"><div class="tb-main">
    <p class="tb-hi">Demo</p><h2>Try any exercise</h2>
    <p class="tb-sub">Every exercise is open here, and nothing you do is saved. A patient only sees the exercises their therapist assigned for today.</p></div></section>`;
}

function renderProgress(S) {
  const { pt, key, pl, todays } = S, d = db(), all = d.sessions(pt.id);
  const days = Array.from({ length: 7 }, (_, k) => P.addDays(key, k - 6));
  const status = (k) => { if (!pl) return "outside"; return P.dayStatus(pl, k, all.filter((s) => P.sessionDay(s) === k), key); };
  const short = (k) => { const [y, m, dd] = k.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString([], { weekday: "narrow" }); };
  const assigned = pl ? P.progress(pl, all, key).assigned : new Set(), recent = all.slice(-3).reverse();
  const streak = P.streak(pl, all, key);
  $("myProgress").innerHTML = `
    <h3>My progress</h3>
    <div class="mp-today"><b class="num">${todays.length}</b><span>${todays.length === 1 ? "session" : "sessions"} today</span></div>
    ${streak ? `<p class="mp-streak"><b class="num">${streak}</b> ${streak === 1 ? "day" : "days"} in a row</p>` : ""}
    <div class="mp-week" aria-label="Last 7 days">${days.map((k) => `<span class="mp-day" data-status="${status(k)}" title="${esc(k)}: ${status(k)}"><i></i>${short(k)}</span>`).join("")}</div>
    ${recent.length ? `<ul class="mp-recent">${recent.map((s) => `<li><span>${esc(s.name)}</span><span class="muted">${s.legacy ? "Before plan" : assigned.has(s.at) ? "Assigned" : "Extra"}</span></li>`).join("")}</ul>` : ""}
    <div class="actions"><button class="btn" id="toMine">See my progress</button><button class="btn alt" id="toLog">See all sessions</button></div>`;
}

// The patient's own progress page: streak, totals, the 30-day plan as a calendar, and each exercise
// with how often it was played and how far the movement has grown.
const DAY_LABEL = { done: "Done", partly: "Some done", missed: "Missed", rest: "Rest day", future: "Coming up", today: "Today", outside: "" };
const FEEL_WORD = { easy: "easy", ok: "just right", hard: "hard", hurt: "painful" };
function renderMine() {
  const d = db(), pt = patient(), key = P.dateKey(new Date()), pl = d.plan(pt.id);
  const all = d.sessions(pt.id), done = all.filter((s) => s.completed !== false);
  const streak = P.streak(pl, all, key), playedToday = done.some((s) => P.sessionDay(s) === key);
  const pr = pl ? P.progress(pl, all, key) : null;
  const minutes = Math.round(done.reduce((n, s) => n + (s.seconds || 0), 0) / 60);
  const activeDays = new Set(done.map(P.sessionDay)).size;
  const fmt = (k, o) => { const [y, m, dd] = k.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString([], o); };
  const streakNote = !streak ? "Do one exercise today to start a new run." : playedToday ? "You practised today. Well done!" : "Do one exercise today to keep it going.";
  const kpi = (id, big, label, note) => `<div class="mine-card kpi" id="${id}"><b class="num">${big}</b><span>${label}</span>${note ? `<small>${note}</small>` : ""}</div>`;

  const cal = pl ? pl.days.map((_, i) => {
    const k = P.addDays(pl.start, i), st = pr.strip[i];
    return `<li class="mine-day" data-status="${st}"><span class="md-num">Day ${i + 1}</span><span class="md-date">${esc(fmt(k, { month: "short", day: "numeric" }))}</span><span class="md-st">${st === "done" ? ICON.check : ""}${esc(DAY_LABEL[st] || "")}</span></li>`;
  }).join("") : "";

  const rows = P.bests(all).map((b) => {
    const def = RC.exercise(b.id), name = (def && def.name) || b.name || b.id;
    const grew = b.bestRange != null && b.firstRange != null && b.bestRange - b.firstRange >= 3;
    const fav = Object.entries(b.feels).sort((x, y) => y[1] - x[1])[0];
    const pct = b.bestRange != null ? Math.min(100, Math.round((b.bestRange / 90) * 100)) : 0;
    return `<li class="mine-ex">
      <div class="mx-name"><b>${esc(name)}</b><span class="muted">Played ${b.count} ${b.count === 1 ? "time" : "times"} · last on ${esc(new Date(b.lastAt).toLocaleDateString([], { month: "short", day: "numeric" }))}${fav ? ` · usually felt ${FEEL_WORD[fav[0]]}` : ""}</span></div>
      ${b.bestRange != null ? `<div class="mx-range"><span class="mx-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><span><b class="num">${esc(b.bestRange)}°</b> biggest movement${grew ? `<span class="mx-up">up from ${esc(b.firstRange)}°</span>` : ""}</span></div>` : ""}
    </li>`;
  }).join("");

  $("vMine").innerHTML = `
    <div class="mine">
      <div class="prose"><h1>My progress</h1><p class="muted">Everything you have done in ReConnect. It is saved on ${(RC.device && RC.device.here) || "this computer"}, and your therapist sees it too.</p></div>
      <div class="mine-kpis">
        ${kpi("mineStreak", streak, streak === 1 ? "day in a row" : "days in a row", streakNote)}
        ${pr ? kpi("minePlan", `${pr.daysDone} of ${pr.daysDue}`, "plan days done", pr.daysDue ? "" : "Your first plan day is today.") : kpi("minePlan", activeDays, activeDays === 1 ? "day practised" : "days practised", "")}
        ${kpi("mineSessions", done.length, done.length === 1 ? "exercise finished" : "exercises finished", "")}
        ${kpi("mineTime", minutes, minutes === 1 ? "minute practising" : "minutes practising", "")}
      </div>
      <section class="mine-card">
        <div class="pv-rowhead"><h2>My 30-day plan</h2>${pl ? `<span class="legend"><i class="lg done"></i>Done <i class="lg partly"></i>Some done <i class="lg missed"></i>Missed <i class="lg rest"></i>Rest</span>` : ""}</div>
        ${pl ? `<ol class="mine-cal" aria-label="Your plan, day by day">${cal}</ol>` : `<p class="muted">Your therapist hasn't set a plan yet. Anything you play still shows up here.</p>`}
      </section>
      <section class="mine-card">
        <h2>My exercises</h2>
        ${rows ? `<p class="muted">Biggest movement is the widest range the camera measured in one session, in degrees. Exercises played with the mouse or by touch have no movement to measure.</p><ul class="mine-list" id="mineList">${rows}</ul>` : `<p class="muted">Nothing yet. Finish any exercise and it shows up here.</p>`}
      </section>
      <div class="actions"><button class="btn" id="mineHome">Back to today</button><button class="btn alt" id="mineLog">See all sessions</button></div>
    </div>`;
}

function render() {
  const S = todayState();
  $("myProgress").hidden = demo();
  if (demo()) { renderDemoBar(); renderLibrary(S); return; }
  renderBar(S); renderToday(S); renderProgress(S);
  if (!$("vMine").hidden) renderMine();
}

// One delegated listener for tiles, filters and the log link (the markup is re-rendered often).
document.addEventListener("click", (e) => {
  const tab = e.target.closest("#libTabs button[data-section]");
  if (tab) { filter = tab.dataset.section; renderLibrary(todayState()); return; }
  const kt = e.target.closest("#kindTabs button[data-kind]");
  if (kt) { kind = kt.dataset.kind; renderLibrary(todayState()); return; }
  if (e.target.closest("#libClear, #libReset")) { query = ""; $("libSearch").value = ""; renderLibrary(todayState()); $("libSearch").focus(); return; }
  if (e.target.closest("#libAll")) { filter = "all"; kind = "all"; renderLibrary(todayState()); return; }
  if (e.target.closest("#toLog, #mineLog")) { RC.show("vLog"); return; }
  if (e.target.closest("#toMine")) { RC.show("vMine"); return; }
  if (e.target.closest("#mineHome")) { RC.goHome(); return; }
  const t = e.target.closest("#library .tile[data-id]");
  if (!t || t.getAttribute("aria-disabled") === "true") return;
  const def = RC.exercise(t.dataset.id), S = todayState();
  if (demo()) { RC.openActivity(def, {}); return; }
  // A patient can open only today's assigned exercises, with the assigned settings (a finished one replays
  // with the same settings and counts as extra practice).
  const mine = S.items.filter((i) => i.exerciseId === def.id && i.def && !i.locked);
  const item = mine.find((i) => !i.done) || mine[mine.length - 1];
  if (item) RC.openActivity(def, { item });
});

document.addEventListener("input", (e) => {
  if (e.target.id !== "libSearch") return;
  query = e.target.value; renderLibrary(todayState());
});
document.addEventListener("keydown", (e) => {
  if (e.target.id === "libSearch" && e.key === "Escape" && query) { e.preventDefault(); query = ""; e.target.value = ""; renderLibrary(todayState()); }
});

RC.patient = { render, renderMine };
})();
