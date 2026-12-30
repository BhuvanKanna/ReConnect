(() => {
"use strict";
const RC = window.RC;
const { $, clamp, lerp, TAU, reduceMotion, store, settings, saveSettings, T, alpha, txt, rr, chime, esc, fmtTime, Game, readTheme } = RC;
const { Input, angles, smoothInput, Link, sendPhone, pushStatus, renderConn, LEVEL_AMP } = RC;
const stageWrap = $("stageWrap");
const show = (...a) => RC.show(...a);
const goHome = (...a) => RC.goHome(...a);
const canvas = $("stage"), g = canvas.getContext("2d");
let W = 800, H = 500, DPR = 1;
function resize() {
  const r = stageWrap.getBoundingClientRect(); DPR = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(300, r.width); H = Math.max(300, r.height);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
new ResizeObserver(() => { resize(); }).observe(stageWrap);


// Free whatever the running exercise holds (its 3D scene) before it is dropped.
Game.release = function () { const i = Game.inst; if (i && i.dispose) { try { i.dispose(); } catch (e) { /* already gone */ } } };

// How a finished session felt, asked on the results sheet and shown to the provider.
const FEEL_LABEL = { easy: "Easy", ok: "Just right", hard: "Hard", hurt: "It hurt" };
const FEEL_MOUTH = { easy: "M8 14.5q4 4 8 0", ok: "M8.5 15h7", hard: "M8 16.5q4-3 8 0", hurt: "M8 17q4-4.5 8 0" };
const feelFace = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/>${k === "hurt" ? '<path d="M7.5 9.5l2 1M16.5 9.5l-2 1"/>' : '<circle class="eye" cx="9" cy="10" r="1.1"/><circle class="eye" cx="15" cy="10" r="1.1"/>'}<path d="${FEEL_MOUTH[k]}"/></svg>`;
const FEEL_REPLY = {
  easy: "Thanks. Your therapist will see this and may make it a little harder.",
  ok: "Thanks. Your therapist will see this.",
  hard: "Thanks. Take a short rest before the next one. Your therapist will see this.",
  hurt: "Thanks for telling us. Stop this exercise for today and let your therapist know. If the pain is strong or doesn't go away, call your doctor.",
};
RC.FEEL_LABEL = FEEL_LABEL;
// Exercises that speak for themselves (word games, the guided therapy sessions) get no spoken cues.
const quietCues = (d) => d.section === "language" || d.section === "sessions";

function fx(kind) {
  chime(kind);
  sendPhone({ type: "haptic", pattern: kind === "error" ? [120, 60, 120] : kind === "big" ? [60, 40, 60, 40, 120] : [50] });
}

// Settings come from the provider's plan item when there is one, otherwise from what this
// patient last used for the exercise, otherwise from the exercise's defaults.
function openActivity(def, opts = {}) {
  const db = RC.db, pt = db && db.patients().find((p) => p.id === db.activePatientId());
  // Standing work stays locked until the provider turns it on (the demo shows everything).
  if (def.safety && !(RC.demoMode && RC.demoMode.active()) && !(pt && pt.enabled && pt.enabled[def.id])) return;
  const per = (settings.per = settings.per || {});
  const base = Object.assign({}, def.defaults, per[def.id] || {});
  const item = opts.item || null;
  const pick = (k) => (item && item[k] != null ? item[k] : base[k]), P = RC.plan;
  // The therapist's settings are where assigned work starts; the patient can still change them on the setup sheet.
  // item.deg: a target the therapist set in degrees (or %), between or beyond the three levels. 0 or missing: the level's own.
  Game.current = { def, item, cfg: { reps: P.realReps(def.id, pick("reps")), level: pick("level"), durationS: pick("durationS"), deg: item ? (def.levelDeg && item.deg > 0 ? item.deg : null) : base.deg || null } };
  if (def.scenes) Game.current.cfg.scene = def.scenes.some((s) => s.id === base.scene) ? base.scene : def.scenes[0].id;
  Game.release(); Game.inst = null; Game.state = "setup";
  $("pTitle").textContent = def.name; $("pMove").textContent = def.movement;
  $("gPName").textContent = def.camera ? def.camName : "Pitch"; $("gRBox").hidden = !!def.camera;
  $("vPlay").classList.toggle("screen-game", !def.camera); // a phone hides the angle readouts of games played by touch
  show("vPlay"); resize(); renderSetup(); pushStatus(true);
}

// ---- the target in degrees (or %), for exercises that show one (def.levelDeg: the value at levels 1, 2 and 3).
// The three levels are quick choices; - and + set anything between and a little beyond.
function targetDeg() { const d = Game.current.def, c = Game.current.cfg; return d.levelDeg ? (c.deg != null ? c.deg : d.levelDeg[c.level]) : null; }
function degRange(d) {
  const a = d.levelDeg[1], b = d.levelDeg[3], span = b - a, step = span <= 12 ? 1 : span <= 24 ? 2 : 5;
  const top = d.camUnit === "%" ? 100 : b + span / 2; // never easier than the resting position, for the leg exercises
  const lo = Math.max(step, d.body && d.body.rest ? d.body.rest + 4 : 0, a - span / 2);
  if (d.typedDeg) return { step, lo: d.typedDeg.min, hi: d.typedDeg.max }; // a target typed in: its own range
  return { step, lo: Math.min(a, Math.ceil(lo / step) * step), hi: Math.max(b, Math.floor(top / step) * step) }; // whole steps, so - and + switch off right at the ends
}
RC.degRange = degRange;
// The hardest level whose target this reaches: what counts toward the plan. 0 = easier than level 1.
function reachedLevel(d, deg, level) { return deg == null || !d.levelDeg ? level : [3, 2, 1].find((l) => deg >= d.levelDeg[l]) || 0; }
// Repetitions: the chips are quick choices; - and + set any number. maxReps: exercises made of long rounds.
const repRange = (d) => ({ step: 1, lo: 1, hi: d.maxReps || Math.max(30, ...d.params.reps) });

function patientSide() {
  const db = RC.db, pt = db && db.patients().find((p) => p.id === db.activePatientId());
  return pt ? pt.side : settings.side;
}
function settingsObj() {
  const c = Game.current.cfg;
  const id = Game.current.def.id, mv = RC.CamMoves && (RC.CamMoves.MOVES[id] || RC.CamMoves.POINT[id]);
  const deg = targetDeg(), own = c.deg != null; // own: set with the - and + buttons, not one of the three levels
  // `deg` is the target shown on the setup sheet. It is the size setting itself for the js/cammoves.js exercises; the
  // leg exercises turn it into their own (js/camlegs.js).
  return { amp: mv ? (own ? deg : mv.deg[c.level] || mv.deg[2]) : LEVEL_AMP[c.level], deg, level: c.level, reps: c.reps, durationS: c.durationS, side: patientSide(), scene: c.scene, camera: !!Game.current.def.camera, body: Game.current.def.body, dirs: (Game.current.item && Game.current.item.dirs) || 0 };
}
function setupControls() {
  const d = Game.current.def, c = Game.current.cfg, item = Game.current.item, p = d.params || {}, unit = d.camUnit || "°";
  const lvl = (v) => (d.levelDeg ? `${d.levelDeg[v]}${unit}` : ["Easy", "Medium", "Hard"][v - 1] || v);
  const seg = (id, key, vals, label, fmt, cur, more = "") => (vals ? `<div class="field"><label id="${id}L">${label}</label><div class="segrow"><div class="seg" id="${id}" data-key="${key}" role="group" aria-labelledby="${id}L">${vals.map((v) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${fmt(v)}</button>`).join("")}</div>${more}</div></div>` : "");
  // `typed`: the middle is a box to type the number in (d.typedDeg), not just the number shown
  const stepper = (key, value, text, r, what, typed) => `<div class="stepper" data-key="${key}"><button type="button" data-d="-1" aria-label="${what}: less"${value <= r.lo ? " disabled" : ""}>−</button>${typed ? `<span class="num typed"><input type="number" inputmode="numeric" min="${r.lo}" max="${r.hi}" step="1" value="${value}" aria-label="${what} in ${unit === "°" ? "degrees" : unit}, ${r.lo} to ${r.hi}"><span aria-hidden="true">${unit}</span></span>` : `<b class="num" aria-live="polite">${text}</b>`}<button type="button" data-d="1" aria-label="${what}: more"${value >= r.hi ? " disabled" : ""}>+</button></div>`;
  const deg = targetDeg();
  // Exercises with several worlds to choose from (Trunk Twist): the patient can always pick, even for assigned work.
  const scenes = d.scenes ? `<div class="field scenefield"><label>Scene</label><div class="scenes" id="setScene">${d.scenes.map((s) => `<button data-s="${s.id}" aria-pressed="${s.id === c.scene}"><span class="sc-ic" aria-hidden="true">${s.icon}</span>${s.name}</button>`).join("")}</div></div>` : "";
  return `${scenes}<div class="setctl">${
    seg("setLevel", "level", p.level, d.levelDeg ? `Target ${d.camLabel}` : "Level", lvl, c.deg != null ? p.level.find((v) => d.levelDeg[v] === c.deg) : c.level, d.levelDeg ? stepper("deg", deg, `${deg}${unit}`, degRange(d), "Target", !!d.typedDeg) : "")}${
    seg("setReps", "reps", p.reps, "Repetitions", String, c.reps, p.reps ? stepper("reps", c.reps, c.reps, repRange(d), "Repetitions") : "")}${
    seg("setDur", "durationS", p.durationS, "Time", fmtTime, c.durationS)}</div>
    ${item ? `<p class="note assigned" id="planNote">${planNote()}</p>` : ""}`;
}
// Hip Three-Way kept to one direction by the therapist (plan item dirs). 0: all three.
const DIRS = { 1: "Forward only", 2: "Side only", 3: "Back only" };
RC.DIRS = DIRS;
// Assigned work: what the therapist set, and whether the settings chosen now still fill it.
function planNote() {
  const { item, def, cfg } = Game.current, R = RC.plan.realReps;
  const own = def.levelDeg && item.deg > 0; // a target in degrees set by the therapist
  const set = [item.reps ? `${R(def.id, item.reps)} repetitions` : "", item.durationS ? fmtTime(item.durationS) : "", own ? `${item.deg}${def.camUnit || "°"} ${def.camLabel}` : item.level ? (def.levelDeg ? `${def.levelDeg[item.level]}${def.camUnit || "°"} ${def.camLabel}` : `${["Easy", "Medium", "Hard"][item.level - 1]} level`) : "", item.elbow === 1 ? "elbow bent" : "", item.allowHike === 1 ? "a little shoulder lift is OK" : "", DIRS[item.dirs] ? DIRS[item.dirs].toLowerCase() : ""].filter(Boolean).join(", ");
  const less = (item.reps && cfg.reps < R(def.id, item.reps)) || (item.durationS && cfg.durationS < item.durationS) || (own ? targetDeg() < item.deg : item.level && reachedLevel(def, cfg.deg, cfg.level) < item.level);
  return `Set by your therapist for today: ${set}. ${less ? "You picked less than that. That is fine for practice, but it won't tick off today's plan." : "You can change it if you need to."}`;
}

// The instructions for one exercise (js/guides.js), falling back to its short description.
// {side} in the words becomes the side being trained.
const sided = (s) => (typeof s === "string" ? s.replace(/\{side\}/g, patientSide() === "left" ? "left" : "right") : s);
const guideOf = (d) => {
  const g = RC.GUIDES && RC.GUIDES[d.id]; if (!g) return { goal: d.desc, steps: [], unit: "" };
  // The camera exercises' generic first step names what this exercise needs the camera to see (Dec 30 2026), e.g.
  // "your right shoulder, elbow and hand", instead of just "you".
  const CHECK = "Check the camera can see you in the <b>corner window</b>.";
  const see = d.camera && RC.CamTrack && RC.CamTrack.kindOf(d) ? RC.CamTrack.needs(d) : null;
  const step = (s) => (see && s === CHECK ? `Check the camera can see <b>${see}</b> in the corner window.` : sided(s));
  return Object.assign({}, g, { goal: sided(g.goal), ready: sided(g.ready), rep: sided(g.rep), tip: sided(g.tip), steps: g.steps.map(step) });
};
// "lift" -> "lifts"; "glass|glasses" names an irregular plural.
function plural(unit, n) {
  const [one, many] = unit.split("|");
  if (n === 1) return one;
  if (many) return many;
  return /(s|sh|ch|x)$/.test(one) ? one + "es" : /[^aeiou]y$/.test(one) ? one.slice(0, -1) + "ies" : one + "s";
}
const spoken = (s) => (s < 60 ? `${s} seconds` : s % 60 ? fmtTime(s) : `${s / 60} minute${s === 60 ? "" : "s"}`);
// The safety line: the guide's own, or one chosen from where the exercise is done.
function safetyOf(d, gd) {
  if (gd.safe) return gd.safe;
  const pose = RC.poses.poseOf(d);
  if (d.safety === "standing") return "Stand at a sturdy counter you can hold, with a chair behind you and someone nearby. Sit down if you feel dizzy or unsteady.";
  if (pose === "thighLying" || pose === "sideLying") return "Lie on a firm bed or a mat. Take your time getting down and back up.";
  if (pose === "head") return "Move slowly and only as far as is comfortable. Stop if you feel dizzy.";
  if (d.control === "tilt" || d.control === "accel") return "Sit in a sturdy chair without wheels. Move only as far as is comfortable, and stop if anything hurts.";
  if (d.control === "guided") return "Go at your own pace, and stop if anything hurts.";
  return null; // tap and brain games
}

// On a phone or tablet: where to stand the phone for this exercise, picked from what its camera set-up asks for.
function phonePlace(d, mount) {
  const m = mount + " " + RC.CamTrack.needs(d), what = RC.device.phone ? "phone" : "tablet";
  let where;
  if (/low down/i.test(m)) where = `Put your ${what} on the floor or a low step, leaning against something so it stays still, with the screen toward you.`;
  else if (/\blie\b|lying|bed|mat\b/i.test(m)) where = `Put your ${what} on a chair or stool beside the bed or mat, leaning against something so it stays still, with the screen toward you.`;
  else if (/at a table/i.test(m)) where = `Lean your ${what} against something on the table in front of you, with the screen toward you.`;
  else if (/whole body|shoulder to foot|head to feet|leg/i.test(m)) where = `Stand your ${what} upright (tall) on a shelf, a chair or the floor against a wall, so it stays still and sees all of you.`;
  else where = `Stand your ${what} up on a table or shelf at about chest height, leaning against something so it stays still, with the screen toward you.`;
  return `<b>Where to put your ${what}:</b> ${where} When you start, the camera picture stays big until it can see you.`;
}

const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
function renderSetup(opts = {}) {
  const d = Game.current.def, c = Game.current.cfg, gd = guideOf(d), sideTxt = patientSide() === "left" ? "left" : "right";
  const moves = d.camera; // played with the camera (js/cammoves.js, js/camlegs.js); everything else is played on the screen
  // Today's amount in words, from the settings below (they re-render this sheet when changed).
  const amount = c.durationS ? `for ${spoken(c.durationS)}` : c.reps && gd.unit ? `${c.reps} ${plural(gd.unit, c.reps)}` : c.reps ? `${c.reps} times` : "";
  const safe = safetyOf(d, gd);
  // Where to put the camera (motion exercises), then the two-panel picture of the movement (js/moveart.js).
  const camTxt = moves ? sided(d.camMount || d.mount || "").replace("exercising", sideTxt + " (affected)") : "";
  const dev = RC.device || {}, here = dev.here || "this computer";
  // Most camera setups already say what the camera needs to see; the note says it only when they don't.
  const camNeeds = moves && !/needs to see|\bsees\b|only that hand in view/i.test(camTxt) ? `The camera needs to see ${RC.CamTrack.needs(d)}. ` : "";
  const phoneTip = moves && dev.touch ? `<p class="brief-phone-tip">${phonePlace(d, camTxt)}</p>` : "";
  const readyCard = moves ? `<section class="brief-card ready" aria-labelledby="bReady"><h3 id="bReady">Set up the camera</h3>${phoneTip}<p class="brief-ready">${camTxt}</p><p class="note">${camNeeds}Video stays on ${here}.</p></section>` : "";
  // "Watch how": the looping animated demo of the motion (js/movedemo.js); the still pictures only where there is none.
  const demo = RC.moveDemo && RC.moveDemo.has(d.id), demoSay = demo ? RC.moveDemo.label(d.id, sideTxt) : null;
  const art = !demo && RC.moveArt ? RC.moveArt.svg(d.id) : "";
  const moveCard = demo ? `<section class="brief-card move" aria-labelledby="bMove"><h3 id="bMove">Watch how</h3><div id="moveDemo" class="dm-wrap"></div></section>`
    : art ? `<section class="brief-card move" aria-labelledby="bMove"><h3 id="bMove">Move like this</h3>${art}</section>` : "";
  const level = d.params && d.params.level ? (d.levelDeg ? `${targetDeg()}${d.camUnit || "°"} ${d.camLabel}` : `${["Easy", "Medium", "Hard"][c.level - 1]} level`) : "";
  stageWrap.classList.add("briefing");
  $("overlay").hidden = false; $("banner").hidden = true;
  $("sheet").style.animation = opts.quiet ? "none" : ""; // changing a setting redraws the sheet in place
  $("sheet").innerHTML = `
    <div class="brief-head">
      <div class="brief-title"><h2>${d.name}</h2><button class="btn alt readit" id="readIt" type="button" aria-pressed="false">${SPEAKER}Read it to me</button></div>
      <p class="brief-goal">${gd.goal}</p>
      ${amount || level ? `<p class="brief-today"><span class="btag">Today</span>${[amount, level].filter(Boolean).map((s) => `<b${s === level && d.levelDeg ? ' id="briefTarget"' : ""}>${s}</b>`).join('<span aria-hidden="true">·</span>')}</p>` : ""}
    </div>
    ${readyCard || moveCard ? `<div class="brief-grid${readyCard && moveCard ? " two" : ""}">${readyCard}${moveCard}</div>` : ""}
    ${!moves && gd.ready ? `<p class="brief-note"><span class="btag">Get ready</span>${gd.ready}</p>` : ""}
    ${d.camPoint && !dev.touch ? `<p class="brief-note"><span class="btag">Or use the camera</span>Pick with your hand instead of the mouse. ${d.camMount} Move your hand to steer the pointer, and hold it still on your choice to pick it.</p>` : ""}
    <section class="brief-card do" aria-labelledby="bDo">
      <h3 id="bDo">What to do</h3>
      <ol class="brief-steps">${gd.steps.map((h) => `<li><span>${h}</span></li>`).join("")}</ol>
      ${gd.rep ? `<p class="brief-rep"><b>That is one ${gd.unit ? plural(gd.unit, 1) : "repetition"}:</b> ${gd.rep}</p>` : c.durationS ? `<p class="brief-rep"><b>Keep going for ${spoken(c.durationS)}.</b> It stops by itself when the time is up.</p>` : ""}
    </section>
    ${gd.tip ? `<p class="brief-note"><span class="btag tip">Tip</span>${gd.tip}</p>` : ""}
    ${safe ? `<p class="brief-note"><span class="btag safe">Safety</span>${safe}</p>` : ""}
    ${setupControls()}
    <div class="actions brief-go"><button class="btn amber" id="goStart">${moves ? "Start with camera" : "Start"}</button>${d.camPoint && !dev.touch ? '<button class="btn alt" id="goPoint">Start with camera</button>' : ""}</div>`;
  // Read the sheet aloud on request, and by itself when Voice is on.
  const speech = () => [d.name + ".", gd.goal, moves && dev.touch ? phonePlace(d, camTxt) : "", amount || level ? `Today: ${[amount, level].filter(Boolean).join(", ")}.` : "",
    demoSay ? `${demoSay.part}. ${demoSay.say}` : "",
    gd.ready ? `Get ready. ${gd.ready}` : "", gd.steps.length ? "What to do." : "", ...gd.steps.map((h, i) => `Step ${i + 1}. ${h}`),
    gd.rep ? `That is one ${gd.unit ? plural(gd.unit, 1) : "repetition"}: ${gd.rep}` : "", gd.tip ? `Tip. ${gd.tip}` : "", safe ? `Safety. ${safe}` : ""]
    .filter(Boolean).map((x) => RC.voice.plain(x).replace(/([^.!?])$/, "$1.")).join(" ");
  if (demo) RC.moveDemo.mount($("moveDemo"), d.id, { side: sideTxt, camera: !!d.camera });
  RC.voice.readButton($("readIt"), speech);
  if (settings.voice && RC.voice.ok && !opts.quiet) $("readIt").click();
  // Motion exercises turn the camera on; tap and brain games are played on the screen.
  // Pointer games: the mouse by default (camera off, so it doesn't steer), or the hand followed by the camera.
  $("goStart").onclick = () => { if (moves) RC.CamTrack.enable(); else if (d.camPoint) RC.CamTrack.disable(); begin(); };
  if ($("goPoint")) $("goPoint").onclick = () => { RC.CamTrack.enable(); begin(); };
  const sc = $("setScene");
  if (sc) sc.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-s]"); if (!b) return;
    Game.current.cfg.scene = b.dataset.s;
    settings.per[d.id] = Object.assign({}, settings.per[d.id] || {}, { scene: b.dataset.s }); saveSettings();
    RC.voice.stop(); renderSetup({ quiet: true });
  });
  $("sheet").querySelectorAll(".setctl .seg").forEach((el) => el.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]"); if (!b || b.disabled) return;
    change(el.dataset.key, Number(b.dataset.v));
  }));
  $("sheet").querySelectorAll(".setctl .stepper").forEach((el) => el.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-d]"); if (!b || b.disabled) return;
    const key = el.dataset.key, r = key === "deg" ? degRange(d) : repRange(d), dir = Number(b.dataset.d);
    const now = key === "deg" ? targetDeg() : Game.current.cfg.reps;
    // the next multiple of the step in that direction, so 100 goes to 105, and 113 to 115
    const next = dir > 0 ? Math.floor(now / r.step + 1) * r.step : Math.ceil(now / r.step - 1) * r.step;
    change(key, clamp(next, r.lo, r.hi), `.stepper[data-key="${key}"] [data-d="${dir}"]`);
  }));
  // A target typed in the box (d.typedDeg). Each keystroke that makes a whole number in range sets it at once, without
  // drawing the sheet again: a redraw as the box loses focus would swallow the click on Start that took the focus.
  // Leaving the box (or Enter) puts a number out of range back inside it, or the current target if it isn't one.
  const box = $("sheet").querySelector('.stepper[data-key="deg"] input');
  if (box) {
    const r = degRange(d), read = () => (box.value.trim() === "" ? NaN : Math.round(Number(box.value)));
    box.addEventListener("input", () => { const v = read(); if (v >= r.lo && v <= r.hi) { set("deg", v); quietRefresh(); } });
    box.addEventListener("change", () => { const v = read(), ok = Number.isFinite(v) ? clamp(v, r.lo, r.hi) : targetDeg(); box.value = ok; if (ok !== targetDeg()) { set("deg", ok); quietRefresh(); } });
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); box.dispatchEvent(new Event("change")); } });
  }
  // What depends on the target, brought up to date in place: the level chips, - and +, today's line and the plan note.
  function quietRefresh() {
    const cfg = Game.current.cfg, r = degRange(d), deg = targetDeg(), unit = d.camUnit || "°", sh = $("sheet");
    sh.querySelectorAll("#setLevel [data-v]").forEach((b) => b.setAttribute("aria-pressed", String(cfg.deg == null && Number(b.dataset.v) === cfg.level)));
    const st = sh.querySelector('.stepper[data-key="deg"]');
    st.querySelector('[data-d="-1"]').disabled = deg <= r.lo; st.querySelector('[data-d="1"]').disabled = deg >= r.hi;
    const today = sh.querySelector("#briefTarget"); if (today) today.textContent = `${deg}${unit} ${d.camLabel}`;
    const note = $("planNote"); if (note) note.textContent = planNote();
  }
  function set(key, v) {
    const cfg = Game.current.cfg;
    cfg[key] = v; if (key === "level") cfg.deg = null; // a level is its own target
    if (key === "deg") { const l = [1, 2, 3].find((x) => d.levelDeg[x] === v); cfg.level = Math.max(1, reachedLevel(d, v, cfg.level)); if (l) cfg.deg = null; }
    if (!Game.current.item) { settings.per[d.id] = Object.assign({}, cfg); saveSettings(); } // assigned work always starts from the plan
  }
  function change(key, v, refocus) {
    set(key, v);
    RC.voice.stop(); renderSetup({ quiet: true });
    // the sheet was drawn again: keep the keyboard on the button just pressed
    const again = $("sheet").querySelector(refocus || `.seg[data-key="${key}"] [data-v="${v}"]`); if (again) again.focus({ preventScroll: true });
  }
}

function begin() {
  // Leave the setup sheet's layout first, so the game is made at the stage's playing size (the sheet can make the
  // stage much taller, above all on a phone).
  stageWrap.classList.remove("briefing"); resize();
  const S = settingsObj();
  Game.release();
  Game.inst = Game.current.def.make(S);
  Game.inst.S = S;
  if (S.camera) { // say so when the camera can't see the movement; the game waits (frame() below)
    const inst = Game.inst, status = inst.status.bind(inst);
    Game.camLost = false;
    inst.status = () => (Game.camLost ? { title: RC.CamTrack.active() ? "Step into view" : "Starting the camera", text: RC.CamTrack.wrongSide() || `The camera needs to see ${RC.CamTrack.needs(Game.current.def)}.`, tone: "warn" } : status());
  }
  Game.rec = []; Game.t0 = performance.now(); Game.state = "play"; if (RC.CamTrack) RC.CamTrack.begin(); stageWrap.classList.remove("briefing");
  RC.voice.stop();
  RC.voice.resetCues();
  $("overlay").hidden = true; $("banner").hidden = false;
  startPad();
  pushStatus(true);
}

// Phone touch pad: shown on the phone while a pad exercise runs. If the phone drops out mid-way the
// exercise keeps going and its on-stage keys take over.
function startPad() {
  const d = Game.current.def;
  Game.padActive = false; Game.padFallback = false; Game.padAck = false;
  if (d.pad && Input.phone && Link.conn && Link.conn.open) {
    sendPhone({ type: "pad", layout: d.pad, labels: Game.inst.padLabels ? Game.inst.padLabels() : null });
    Game.padActive = true;
  }
}
function endPad() { if (Game.padActive) sendPhone({ type: "pad", layout: null }); Game.padActive = false; Game.padFallback = false; }
function padDisconnected() {
  if (!Game.padActive || Game.state !== "play") return false;
  Game.padActive = false; Game.padFallback = true; Game.padAck = false;
  return true;
}

function pauseForPhone() {
  Game.state = "paused";
  $("overlay").hidden = false;
  $("sheet").innerHTML = `<h2>Paused: the phone disconnected</h2><p class="muted">Keep the ReConnect page open on the phone. The activity resumes as soon as it reconnects.</p>`;
}
function resume() { Game.state = "play"; $("overlay").hidden = true; pushStatus(true); }

let flashT = 0;
function flash(title, text, tone) { Game.banner = { title, text, tone }; flashT = performance.now() + 1600; }

// Build and save the session; `assigned` says whether it filled one of today's plan items.
function record(completed) {
  const def = Game.current.def, inst = Game.inst, S = inst.S;
  const a = analyze(Game.rec, inst.reps());
  const own = inst.stats();
  const entry = {
    at: new Date().toISOString(), id: def.id, name: def.name, movement: def.movement, side: S.side, targetDeg: def.levelDeg ? S.deg : S.amp,
    reps: inst.reps(), goal: inst.goal(), level: reachedLevel(def, def.levelDeg ? S.deg : null, S.level), targetReps: S.reps, durationS: S.durationS,
    seconds: Math.round((performance.now() - Game.t0) / 1000), input: def.camera ? "camera" : "screen",
    pitch: a.pitch, roll: a.roll, peaksPerRep: a.peaksPerRep, activeS: Math.round(a.activeS),
    extra: own.map(([k, v]) => [k, String(v)]),
  };
  // Camera tracking (js/camtrack.js): a compact summary, plus readable lines in the session's extra list.
  const cam = RC.CamTrack && RC.CamTrack.active() ? RC.CamTrack.summary() : null;
  if (cam && RC.CamTrack.kindOf(def)) entry.input = "camera"; // the measured body angle drove the game
  if (cam) { entry.cam = cam; entry.extra = entry.extra.concat(RC.CamTrack.extraLines(cam)); }
  // Eye movement exercises (js/games/eyes.js): the eye tracker's summary numbers, never video.
  if (inst.eyeSummary) { entry.eye = inst.eyeSummary(); if (entry.eye.tracked) entry.input = "camera"; }
  const db = RC.db, P = RC.plan, pid = db.activePatientId(), key = P.dateKey(new Date());
  Object.assign(entry, { patientId: pid, completed });
  if (RC.demoMode && RC.demoMode.active()) { entry.assigned = false; entry.demo = true; return { entry, a, own }; } // demo: nothing saved
  const todays = db.sessions(pid).filter((s) => P.sessionDay(s) === key);
  entry.assigned = completed && P.matchDay(P.itemsFor(db.plan(pid), key), todays.concat(entry)).assignedAt.has(entry.at);
  db.addSession(entry);
  return { entry, a, own };
}
// Test hook: end the running exercise now (recorded as not completed) and return to the library.
Game.finishNow = function () { if (Game.inst && Game.state === "play") record(false); goHome(); };

function finish() {
  Game.state = "results";
  const def = Game.current.def;
  const { entry, a, own } = record(true);
  endPad();
  fx("big");
  $("overlay").hidden = false; $("banner").hidden = true;
  const fmtR = (r) => r ? `${r[0] > 0 ? "+" : ""}${r[0]}° to ${r[1] > 0 ? "+" : ""}${r[1]}°` : "–";
  // What was counted, in words: the game's own name for it when the game shows the same count ("Pairs"),
  // else the guide's unit when the count is the one set on the setup sheet ("10 lifts"), else repetitions.
  const gd = guideOf(def), measuredHere = RC.plan.measured(entry), repsTxt = `${entry.reps} / ${entry.goal}`;
  const same = own.find(([, v]) => String(v) === repsTxt);
  const useUnit = !same && gd.unit && entry.targetReps != null && entry.goal === entry.targetReps;
  const unitN = (n) => (useUnit ? plural(gd.unit, n) : n === 1 ? "repetition" : "repetitions");
  const countLabel = same ? same[0] : unitN(2).replace(/^./, (c) => c.toUpperCase());
  const sameWord = same && (entry.goal === 1 && /^[a-z]+s$/i.test(same[0]) ? same[0].slice(0, -1) : same[0]).toLowerCase(); // "1 shape"
  const countWords = (n) => (same ? `${n} of ${entry.goal} ${sameWord}` : `${n} ${unitN(n)}`);
  const stats = [
    [countLabel, repsTxt],
    ["Time", fmtTime(entry.seconds)],
    // A game's own count or clock repeats the two above, so those are left out.
    ...own.filter(([k, v]) => !/^time$/i.test(k) && String(v) !== repsTxt),
    // Angles only mean something when a camera (or the old phone link) measured the body; a mouse or touch session has none.
    ...(measuredHere ? [
      [def.camera ? `${def.camName} range` : "Pitch range", fmtR(a.pitch)],
      ...(def.camera ? [] : [["Roll range", fmtR(a.roll)]]),
      ["Speed peaks per rep (smoothness)", a.peaksPerRep == null ? "–" : String(a.peaksPerRep)],
    ] : []),
  ];
  $("sheet").innerHTML = `
    <h2>${def.name}: ${countWords(entry.reps)} in ${fmtTime(entry.seconds)}</h2>
    <p class="muted sheet-sub">Session complete · ${{ mouse: "mouse mode", camera: "camera", screen: "on screen" }[entry.input] || "phone"}</p>
    <div class="feel" role="group" aria-labelledby="feelQ">
      <h3 id="feelQ">How did that feel?</h3>
      <div class="feel-btns">${Object.keys(FEEL_LABEL).map((k) => `<button type="button" data-feel="${k}" aria-pressed="false">${feelFace(k)}<span>${FEEL_LABEL[k]}</span></button>`).join("")}</div>
      <p class="feel-msg" id="feelMsg" aria-live="polite" hidden></p>
    </div>
    <div class="stats">${stats.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join("")}</div>
    <p class="note">${entry.demo ? "Demo: this isn't saved." : entry.assigned ? "This counts toward today's plan." : "Saved as extra practice."}${measuredHere ? " Smoothness counts speed peaks per repetition, as mRehab does with its jerk score; fewer peaks means a smoother movement." : ""}</p>
    <div class="actions"><button class="btn" id="home">${entry.demo ? "Back to exercises" : "Back to today"}</button><button class="btn alt" id="again">Play again</button></div>`;
  $("sheet").querySelector(".feel-btns").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-feel]"); if (!b) return;
    const k = b.dataset.feel;
    if (!entry.demo) RC.db.updateSession(entry.patientId, entry.at, { feel: k });
    $("sheet").querySelectorAll(".feel-btns button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const m = $("feelMsg"); m.hidden = false; m.textContent = FEEL_REPLY[k]; m.classList.toggle("hurt", k === "hurt");
    if (settings.voice) RC.voice.say(FEEL_REPLY[k]);
    if (RC.patient) RC.patient.render();
  });
  if (settings.voice) RC.voice.say(`Well done. ${countWords(entry.reps)} in ${spoken(entry.seconds)}. How did that feel?`);
  $("again").onclick = () => renderSetupAgain();
  $("home").onclick = () => goHome();
  pushStatus(true);
  if (RC.patient) RC.patient.render();
}
function renderSetupAgain() { Game.state = "setup"; renderSetup(); pushStatus(true); }

// Range of motion and a simple smoothness measure from the recorded angles.
// Angles are resampled to 20 Hz, angular speed is smoothed, and prominent speed peaks are counted.
// A smooth out-and-back repetition has about two peaks; jerky, corrected movements have more.
function analyze(rec, reps) {
  if (rec.length < 5) return { pitch: null, roll: null, peaksPerRep: null, activeS: 0 };
  let pMin = Infinity, pMax = -Infinity, rMin = Infinity, rMax = -Infinity;
  for (const s of rec) { pMin = Math.min(pMin, s.p); pMax = Math.max(pMax, s.p); rMin = Math.min(rMin, s.r); rMax = Math.max(rMax, s.r); }
  const DT = 0.05, rs = []; let j = 0;
  for (let t = rec[0].t; t <= rec[rec.length - 1].t; t += DT) {
    while (j < rec.length - 2 && rec[j + 1].t < t) j++;
    const a = rec[j], b = rec[j + 1], u = clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    rs.push({ p: lerp(a.p, b.p, u), r: lerp(a.r, b.r, u) });
  }
  const sp = []; for (let i = 1; i < rs.length; i++) sp.push(Math.hypot(rs[i].p - rs[i - 1].p, rs[i].r - rs[i - 1].r) / DT);
  const sm = sp.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(sp.length - 1, i + 2); k++) { s += sp[k]; n++; } return s / n; });
  const sorted = sm.slice().sort((x, y) => x - y), p90 = sorted.length ? sorted[Math.floor(sorted.length * 0.9)] : 0, thr = Math.max(10, p90 * 0.25);
  let peaks = 0, inPeak = false, pk = 0, trough = Infinity, activeS = 0;
  for (const v of sm) {
    if (v > 6) activeS += DT;
    if (!inPeak) { trough = Math.min(trough, v); if (v > thr && v > trough * 1.6 + 2) { inPeak = true; pk = v; } }
    else { pk = Math.max(pk, v); if (v < pk * 0.6) { peaks++; inPeak = false; trough = v; } }
  }
  if (inPeak) peaks++;
  const R = (x) => Math.round(x);
  return { pitch: [R(pMin), R(pMax)], roll: [R(rMin), R(rMax)], peaksPerRep: reps ? +(peaks / reps).toFixed(1) : null, activeS };
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  smoothInput(dt);
  const a = angles();
  if (!$("vPlay").hidden) {
    $("gP").textContent = Game.current && Game.current.def.camera ? "–" : (a.pitch >= 0 ? "+" : "") + Math.round(a.pitch) + "°"; // camera: shown once playing
    $("gR").textContent = (a.roll >= 0 ? "+" : "") + Math.round(a.roll) + "°";
    if (Game.state === "play" && Game.inst) {
      // With the camera on, the measured body angle (camera + phone) drives the game where the exercise is a
      // body movement the camera can see (js/camtrack.js decides); otherwise the phone's own angles do.
      const body = RC.CamTrack ? RC.CamTrack.input(Game.current.def) : null;
      const ai = body ? Object.assign({}, forExercise(a), body.angles) : forExercise(a);
      const cam = Game.current.def.camera; // camera exercises show the real joint angle (hand exercises: how closed, from the game)
      const shown = cam && body ? (Game.inst.camShown ? Game.inst.camShown() : body.shown) : ai.pitch;
      Game.camLost = !!(cam && RC.CamTrack.driving() && !body);
      $("gP").textContent = (shown >= 0 && !cam ? "+" : "") + Math.round(shown) + (cam && Game.current.def.camUnit != null ? Game.current.def.camUnit : "°");
      $("gR").textContent = (ai.roll >= 0 ? "+" : "") + Math.round(ai.roll) + "°";
      if (!Game.camLost && !Game.held) { // held: js/mobile.js asks for a phone to be turned upright first
        Game.inst.update(dt, ai);
        Game.rec.push({ t: (now - Game.t0) / 1000, p: shown, r: ai.roll });
      }
      if (Game.rec.length > 40000) Game.rec.splice(0, 1000);
      for (const e of Game.inst.events.splice(0)) fx(e);
      if (Game.inst.done) finish();
    }
    // Before Start, the goal is the one the setup sheet shows (Game.current.cfg), not the last exercise's.
    const cfg = Game.current && Game.current.cfg;
    $("gReps").textContent = Game.inst ? `${Game.inst.reps()} / ${Game.inst.goal()}` : `0 / ${(cfg && (cfg.durationS ? 0 : cfg.reps)) || settings.reps}`;
    draw(a, now);
    if (Game.state === "play") pushStatus(false);
  }
  requestAnimationFrame(frame);
}

// Phone angles as this exercise reads them: pointing exercises steer sideways by turning (yaw),
// and anatomical directions are mirrored for a left affected side. Mouse mode is left as it is.
function forExercise(a) {
  if (Input.mode !== "phone" || !Game.current) return a;
  const id = Game.current.def.id, P = RC.poses;
  let b = a;
  if (P.POINT.has(id)) b = Object.assign({}, b, { roll: b.yaw });
  if (P.MIRROR.has(id) && patientSide() === "left") b = Object.assign({}, b, { roll: -b.roll, yaw: -b.yaw });
  return b;
}

function draw(a, now) {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  const body = Game.state === "play" && RC.CamTrack ? RC.CamTrack.input(Game.current && Game.current.def) : null;
  if (Game.inst && (Game.state === "play" || Game.state === "paused" || Game.state === "results")) Game.inst.draw(g, W, H, body ? Object.assign({}, forExercise(a), body.angles) : forExercise(a), now / 1000);
  else drawIdle(a, now / 1000);
  // live tilt cursor in the corner shows the input is alive (motion exercises only)
  const ctl = Game.current && Game.current.def.control;
  if (!ctl || ctl === "tilt" || ctl === "accel") {
    const cx = W - 46, cy = H - 46, R = 30;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = alpha(T.surface, 0.85); g.fill(); g.strokeStyle = T.line; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const dx = clamp(a.roll / 60, -1, 1) * (R - 7), dy = -clamp(a.pitch / 60, -1, 1) * (R - 7);
    g.beginPath(); g.arc(cx + dx, cy + dy, 6, 0, TAU); g.fillStyle = T.accent; g.fill();
  }
  // banner
  let b = null;
  if (Game.state === "play" && Game.inst) b = Game.inst.status();
  if (flashT > now && Game.banner) b = Game.banner;
  
  const bn = $("banner");
  if (b && Game.state === "play") {
    bn.hidden = false;
    if ($("bTitle").textContent !== b.title) { $("bTitle").textContent = b.title; if (!quietCues(Game.current.def)) RC.voice.cue(b.title); }
    if ($("bText").textContent !== (b.text || "")) $("bText").textContent = b.text || "";
    bn.className = "banner " + (b.tone || "");
  }
}
function drawIdle(a, t) {
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, T["sky-top"]); grd.addColorStop(1, T["sky-bot"]);
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
}
Object.assign(RC, { openActivity, patientSide, renderSetup, flash, pauseForPhone, resume, finish, endPad, padDisconnected });
requestAnimationFrame(frame);
})();
