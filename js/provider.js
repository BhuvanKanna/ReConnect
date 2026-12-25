// Provider side: patient list, the 30-day plan builder, and (Task 7) progress.
(() => {
"use strict";
const RC = window.RC;
const { $, esc } = RC;
const P = RC.plan;
const db = () => RC.db;
const UI = { patientId: null, day: 0, tab: "plan", q: "", adding: false, safety: null, search: "", pw: false, msg: "", busy: false };
// Cloud mode: patients get a username and password, and adding or approving them goes through the server.
const cloud = () => RC.cloud && RC.cloud.on;
const LEVELS = { 1: "Easy", 2: "Medium", 3: "Hard" };

// The signed-in provider, and the patients on their list.
function me() { const s = db().session(); return s && s.role === "provider" ? s.providerId : null; }
function patients() { return db().patientsOf(me()); }
function current() { const list = patients(); return list.find((p) => p.id === UI.patientId) || list[0] || null; }
function todayKey() { return P.dateKey(new Date()); }
function onTrack(p) {
  const pl = db().plan(p.id);
  if (!pl) return "none";
  const pr = P.progress(pl, db().sessions(p.id), todayKey());
  return !pr.daysDue || pr.daysDone / pr.daysDue >= 0.8 ? "ok" : "behind";
}

// Sessions the patient said hurt in the last 14 days, newest first.
function hurtRecent(p) {
  const since = P.addDays(todayKey(), -13);
  return db().sessions(p.id).filter((s) => s.feel === "hurt" && P.sessionDay(s) >= since).reverse();
}
function hurtAlert(pt) {
  const hurt = hurtRecent(pt);
  if (!hurt.length) return "";
  const when = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  return `<div class="pv-safety pv-hurt" id="pvHurt" role="alert"><p><b>${esc(pt.name)} reported pain ${hurt.length === 1 ? "once" : `${hurt.length} times`} in the last 14 days:</b> ${hurt.slice(0, 5).map((s) => `${esc(s.name)} (${esc(when(s.at))})`).join(", ")}${hurt.length > 5 ? ", …" : ""}. Check in before the next session, and consider a lower level or a different exercise.</p></div>`;
}

function renderSidebar() {
  const cur = current();
  return `<aside class="pv-side">
    <p class="pv-label">${cloud() && RC.cloud.state.me && RC.cloud.state.me.facility ? `Patients at ${esc(RC.cloud.state.me.facility.name)}` : "My patients"}</p>
    <div class="pv-search" role="search"><input id="pvSearch" type="search" placeholder="Search patients" aria-label="Search my patients" autocomplete="off" value="${esc(UI.search)}"></div>
    <ul id="pvPatients" class="pv-patients">${renderPatientList(cur)}</ul>
    ${UI.msg && !UI.adding ? `<p class="pv-msg" role="alert">${esc(UI.msg)}</p>` : ""}
    ${renderSignups()}
    ${UI.adding ? `<form class="pv-new" id="pvNewForm">
        <label for="pvNewName">Name</label><input id="pvNewName" autocomplete="off" required>
        <label for="pvNewSide">Affected side</label><select id="pvNewSide"><option value="right">Right</option><option value="left">Left</option></select>
        ${cloud() ? `<label for="pvNewUser">Username to sign in with</label><input id="pvNewUser" autocomplete="off" autocapitalize="none" spellcheck="false" required>
        <label for="pvNewPass">Password (at least 8 characters)</label><input id="pvNewPass" type="text" autocomplete="off" minlength="8" required>
        <p class="pv-msg" id="pvNewMsg" role="alert"${UI.msg ? "" : " hidden"}>${esc(UI.msg)}</p>` : ""}
        <div class="actions"><button class="btn" id="pvNewSave" type="submit">Add</button><button class="btn alt" type="button" id="pvNewCancel">Cancel</button></div>
      </form>` : `<button class="pv-add" id="pvAddPatient">+ Add patient</button>`}
  </aside>`;
}

function renderPatientList(cur) {
  const all = patients(), q = UI.search.trim().toLowerCase();
  const list = q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all;
  if (!all.length) return cloud() ? '<li class="pv-empty">No patients at your facility yet. Add one, or give patients your facility code so they can sign up.</li>'
    : '<li class="pv-empty">No patients yet. Add one, or approve a new sign-up below.</li>';
  if (!list.length) return `<li class="pv-empty">No patient matches "${esc(UI.search.trim())}".</li>`;
  return list.map((p) => `
      <li><button class="pt${cur && p.id === cur.id ? " on" : ""}" data-id="${esc(p.id)}"><span>${esc(p.name)}</span>${hurtRecent(p).length ? '<b class="pt-hurt" title="Reported pain in the last 14 days">Pain</b>' : ""}<i class="dot ${onTrack(p)}" title="${{ ok: "On track", behind: "Behind", none: "No plan" }[onTrack(p)]}"></i></button></li>`).join("");
}

// Patients who made their own account and that no provider has added yet.
function renderSignups() {
  const list = db().signups();
  if (!list.length) return "";
  const when = (iso) => (iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }) : "");
  return `<div class="pv-signups" id="pvSignups">
    <p class="pv-label">New sign-ups <span class="pv-count">${list.length}</span></p>
    <ul class="pv-patients">${list.map((p) => `
      <li class="pv-signup"><div><b>${esc(p.name)}</b><span>${p.side === "left" ? "Left" : "Right"} side${p.createdAt ? ` · joined ${esc(when(p.createdAt))}` : ""}</span></div>
        <button class="btn pv-approve" data-id="${esc(p.id)}" aria-label="Add ${esc(p.name)} to my patients">Add</button></li>`).join("")}
    </ul></div>`;
}

function chipsFor(day) {
  if (day.rest) return '<span class="cal-rest">Rest</span>';
  return day.items.map((it) => { const d = RC.exercise(it.exerciseId); return `<span class="chip${d && ["scanning", "attention", "memory", "reasoning", "language"].includes(d.section) ? " brain" : ""}" title="${esc(d ? d.name : "")}">${esc(d ? RC.medShort(d) : it.exerciseId)}</span>`; }).join("");
}

function renderCalendar(pl) {
  const [y, m, d] = pl.start.split("-").map(Number);
  const lead = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday-first grid
  const tk = todayKey();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="calpad"></span>');
  pl.days.forEach((day, i) => {
    const key = P.addDays(pl.start, i), [yy, mm, dd] = key.split("-").map(Number);
    const label = new Date(yy, mm - 1, dd).toLocaleDateString([], { month: "short", day: "numeric" });
    cells.push(`<button class="calday${i === UI.day ? " sel" : ""}${key === tk ? " today" : ""}${day.rest ? " rest" : ""}" data-day="${i}" aria-pressed="${i === UI.day}">
      <span class="cal-date"><b>${i + 1}</b> ${esc(label)}</span>${chipsFor(day)}</button>`);
  });
  return `<div class="calhead">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => `<span>${w}</span>`).join("")}</div><div class="cal">${cells.join("")}</div>`;
}

// Form checks the camera makes for this exercise (`form` in js/cammoves.js), and what the provider can relax for this
// patient: a little shoulder hike, or the elbow bent instead of straight. Hip Three-Way can be kept to one direction.
function formOptions(it, opt) {
  const m = RC.CamMoves && RC.CamMoves.MOVES[it.exerciseId];
  if (!m) return "";
  const cur = (k) => (it[k] === 1 ? 1 : 0);
  return `${m.form && m.form.includes("hike") ? `<label>Shoulder hike <select name="allowHike">${opt([0, 1], cur("allowHike"), (v) => (v ? "Allow a little" : "Remind them"))}</select></label>` : ""}${
    m.elbowChoice ? `<label>Elbow <select name="elbow">${opt([0, 1], cur("elbow"), (v) => (v ? "Bent" : "Straight"))}</select></label>` : ""}${
    m.dirChoice ? `<label>Directions <select name="dirs">${opt([0, 1, 2, 3], it.dirs || 0, (v) => (v ? RC.DIRS[v] : "All three"))}</select></label>` : ""}`;
}
// The target for an exercise measured in degrees (or %): the level's own, or a value in steps of 5 (Spero Rehab's
// therapists asked for 5 to 10 degree steps). Saved on the item as `deg` (0 = the level's own).
function targetOption(it, d, opt) {
  if (!d.levelDeg || !RC.degRange) return "";
  const r = RC.degRange(d), unit = d.camUnit || "°", vals = [0];
  // Lantern Lift (d.typedDeg): typed in as any whole number in its range; left empty = the level's own
  if (d.typedDeg) return `<label>Target <span class="typedtarget"><input type="number" name="deg" inputmode="numeric" min="${r.lo}" max="${r.hi}" step="1" value="${it.deg > 0 ? it.deg : ""}" placeholder="${d.levelDeg[it.level] || d.levelDeg[2]}" aria-label="Target in degrees, ${r.lo} to ${r.hi}, empty for the level's own">${unit}</span></label>`;
  for (let v = Math.ceil(r.lo / 5) * 5; v <= r.hi; v += 5) vals.push(v);
  const cur = it.deg > 0 ? it.deg : 0;
  if (cur && !vals.includes(cur)) vals.push(cur), vals.sort((a, b) => a - b);
  return `<label>Target <select name="deg">${opt(vals, cur, (v) => (v ? `${v}${unit}` : `Level's (${d.levelDeg[it.level] || d.levelDeg[2]}${unit})`))}</select></label>`;
}
function itemRow(it, i) {
  const d = RC.exercise(it.exerciseId) || { name: it.exerciseId, params: {} }, p = d.params || {};
  const opt = (vals, cur, fmt) => vals.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${fmt(v)}</option>`).join("");
  return `<li class="item" data-index="${i}">
    <span class="item-name"><b>${esc(RC.medName(d))}</b> ${RC.partTag(it.exerciseId)}${d.safety ? ' <span class="warn-tag">Standing</span>' : ""}<small>${esc(d.name)}</small></span>
    <label>Level <select name="level">${opt(p.level || [1, 2, 3], it.level, (v) => LEVELS[v] || v)}</select></label>
    ${p.reps ? `<label>Reps <select name="reps">${opt(p.reps, it.reps, String)}</select></label>` : ""}
    ${p.durationS ? `<label>Time <select name="durationS">${opt(p.durationS, it.durationS, RC.fmtTime)}</select></label>` : ""}
    ${targetOption(it, d, opt)}
    ${formOptions(it, opt)}
    <button class="iconbtn remove" aria-label="Remove ${esc(d.name)}">×</button></li>`;
}

// Exercises grouped by the body part they target, each led by its medical name, then the game's name.
function renderPicker() {
  const words = UI.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = (d) => [d.name, d.movement, (RC.partOf(d.id) || [])[1]].join(" ").toLowerCase();
  const hits = RC.EXERCISES.filter((d) => words.every((w) => text(d).includes(w)));
  // Anything without a body-part entry yet still shows, under "Other".
  return RC.PARTS.concat([["other", "Other"]]).map(([part, label]) => {
    const list = hits.filter((d) => ((RC.partOf(d.id) || [])[0] || "other") === part);
    return list.length ? `<div class="pick-sec"><p>${esc(label)}</p>${list.map((d) => `<button class="pick" data-id="${esc(d.id)}"><span class="pick-med">+ ${esc(RC.medName(d))}${d.safety ? " ⚠︎" : ""}</span>${RC.partTag(d.id)}<span class="pick-game">${esc(d.name)}</span></button>`).join("")}</div>` : "";
  }).join("") || '<p class="muted">No exercise matches that search.</p>';
}

function renderDay(pt, pl) {
  const day = pl.days[UI.day], key = P.addDays(pl.start, UI.day);
  const [y, m, d] = key.split("-").map(Number);
  const when = new Date(y, m - 1, d).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const s = UI.safety && RC.exercise(UI.safety);
  return `<div class="pv-day" id="pvDay">
    <div class="pv-dayhead"><h2>Day ${UI.day + 1} · ${esc(when)}</h2>
      <label class="toggle"><input type="checkbox" id="pvRest"${day.rest ? " checked" : ""}> Rest day</label></div>
    ${day.rest ? '<p class="muted">Nothing is assigned on rest days.</p>' : `
      ${day.items.length ? `<ul class="items">${day.items.map(itemRow).join("")}</ul>` : '<p class="muted">No exercises yet. Add some below.</p>'}
      ${s ? `<div class="pv-safety" id="pvSafety" role="alert"><p><b>${esc(s.name)} is done standing.</b> Only assign it if ${esc(pt.name)} can stand safely with a chair behind them and someone nearby. Assigning it turns it on for this patient.</p>
        <div class="actions"><button class="btn" id="pvSafetyYes">Turn on and assign</button><button class="btn alt" id="pvSafetyNo">Cancel</button></div></div>` : ""}
      <div class="pv-pick"><label for="pvPickQ">Add an exercise</label><input id="pvPickQ" type="search" placeholder="Search by body part, movement or name, like “knee” or “shoulder flexion”" value="${esc(UI.q)}" autocomplete="off">
        <div class="pick-list" id="pvPick">${renderPicker()}</div></div>`}
  </div>`;
}

function renderPlanTab(pt) {
  const pl = db().plan(pt.id);
  if (!pl) return `<div class="pv-card pv-start"><h2>No plan yet</h2><p class="muted">Choose the first day of ${esc(pt.name)}'s 30-day plan.</p>
    <label>Start date <input type="date" id="pvStart"></label></div>`;
  return `<div class="pv-card">
      <div class="pv-planhead"><label>Start date <input type="date" id="pvStart" value="${esc(pl.start)}"></label>
        <button class="btn alt" id="pvCopyWeek">Copy week 1 to all weeks</button></div>
      ${renderCalendar(pl)}</div>
    <div class="pv-card">${renderDay(pt, pl)}</div>`;
}

function render() {
  const pt = current();
  if (pt) UI.patientId = pt.id;
  const enabled = (pt && pt.enabled) || {};
  $("vProvider").innerHTML = `<div class="pv">
    ${renderSidebar()}
    <div class="pv-main">${pt ? `
      <div class="pv-head"><div><h1>${esc(pt.name)}</h1><p class="muted"><span class="pv-sidepick">Affected side <span class="seg" role="group" aria-label="Affected side"><button type="button" id="pvSide-right" aria-pressed="${pt.side !== "left"}">Right</button><button type="button" id="pvSide-left" aria-pressed="${pt.side === "left"}">Left</button></span></span>${cloud() && pt.username ? ` · username <b class="pv-user">${esc(pt.username)}</b> · <button class="linkbtn" id="pvPwOpen" type="button">Set a new password</button>` : ""}</p>
        ${cloud() && UI.pw ? `<form class="pv-pw" id="pvPwForm"><label for="pvPw">New password for ${esc(pt.name)}</label><input id="pvPw" type="text" autocomplete="off" minlength="8" required>
          <button class="btn" type="submit">Save</button><button class="btn alt" type="button" id="pvPwCancel">Cancel</button>
          <span class="pv-msg" id="pvPwMsg" role="status"></span></form>` : ""}</div>
        <div class="seg" role="group" aria-label="View"><button id="pvTabPlan" aria-pressed="${UI.tab === "plan"}">Plan</button><button id="pvTabProgress" aria-pressed="${UI.tab === "progress"}">Progress</button></div></div>
      <div class="pv-flags"><span class="muted">Standing exercises:</span>
        ${RC.EXERCISES.filter((d) => d.safety).map((d) => `<label class="toggle"><input type="checkbox" id="pvEnable-${esc(d.id)}"${enabled[d.id] ? " checked" : ""}> ${esc(d.name)}</label>`).join("")}</div>
      ${hurtAlert(pt)}
      ${UI.tab === "plan" ? renderPlanTab(pt) : progressView(pt)}` : '<p class="muted">Add a patient to get started, or add one of the new sign-ups from the list on the left.</p>'}
    </div></div>`;
}

// ---------------------------------------------------------------- progress
const CSV_COLS = ["at", "id", "name", "movement", "side", "targetDeg", "reps", "goal", "level", "seconds", "input", "pitch", "roll", "peaksPerRep", "activeS", "extra", "patientId", "assigned", "completed", "targetReps", "durationS", "legacy", "feel"];
const STATUS_LABEL = { done: "Done", partly: "Partly done", missed: "Missed", rest: "Rest", future: "Coming up", today: "Today", outside: "" };
function kindOf(s, assigned) { return s.legacy ? "Before plan" : assigned.has(s.at) ? "Assigned" : "Extra"; }
function resultOf(s) {
  const first = (s.extra || [])[0];
  return `${s.completed === false ? "Stopped early · " : ""}${s.reps != null ? `${s.reps}/${s.goal}` : ""}${first ? ` · ${first[0]} ${first[1]}` : ""}`;
}
function progressView(pt) {
  const pl = db().plan(pt.id), sessions = db().sessions(pt.id), tk = todayKey();
  const pr = P.progress(pl, sessions, tk);
  const fmtDate = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  const rows = sessions.slice().reverse().slice(0, 60).map((s) => {
    const i = P.dayIndex(pl, P.sessionDay(s));
    return `<tr><td class="num">${i >= 0 ? i + 1 : "–"}</td><td class="num">${esc(fmtDate(s.at))}</td><td><b>${esc(s.name)}</b>${s.input === "mouse" ? ' <span class="chip">mouse</span>' : s.input === "screen" ? ' <span class="chip">on screen</span>' : ""}</td>
      <td>${esc(resultOf(s))}</td><td class="num">${Array.isArray(s.pitch) && P.measured(s) ? `${esc(s.pitch[0])}° to ${esc(s.pitch[1])}°` : "–"}</td><td class="felt"${s.feel ? ` data-feel="${esc(s.feel)}"` : ""}>${esc(RC.FEEL_LABEL[s.feel] || "–")}</td><td class="kind">${kindOf(s, pr.assigned)}</td></tr>`;
  }).join("");
  const plan = pl ? pl.days.map((d, i) => `<li><b>Day ${i + 1}</b> ${d.rest || !d.items.length ? "Rest" : d.items.map((it) => esc((RC.exercise(it.exerciseId) || { name: it.exerciseId }).name) + (it.reps ? ` ×${esc(it.reps)}` : "")).join(", ")}</li>`).join("") : "";
  return `
    <div class="pv-kpis">
      <div class="pv-card kpi"><b id="pvKpiDays" class="num">${pr.daysDone}/${pr.daysDue}</b><span>Assigned days done</span></div>
      <div class="pv-card kpi"><b id="pvKpiExtra" class="num">+${pr.extra}</b><span>Extra sessions</span></div>
      <div class="pv-card kpi"><b id="pvKpiRange" class="num">${pr.range ? `${esc(pr.range.first)}° → ${esc(pr.range.last)}°` : "–"}</b><span>Shoulder raise, first to latest</span></div>
    </div>
    <div class="pv-card">
      <div class="pv-rowhead"><h2>Adherence</h2><span class="legend"><i class="lg done"></i>Done <i class="lg partly"></i>Partly <i class="lg missed"></i>Missed <i class="lg rest"></i>Rest</span></div>
      ${pl ? `<div class="strip">${pr.strip.map((st, i) => `<span data-status="${st}" title="Day ${i + 1}: ${STATUS_LABEL[st]}"></span>`).join("")}</div>` : '<p class="muted">No plan yet.</p>'}
    </div>
    <div class="pv-card">
      <div class="pv-rowhead"><h2>Sessions</h2><div class="actions"><button class="btn alt" id="pvExportCsv">Export CSV</button><button class="btn alt" id="pvPrint">Print report</button></div></div>
      ${rows ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Sessions table"><table id="pvSessions"><thead><tr><th>Day</th><th>Date</th><th>Exercise</th><th>Result</th><th>Range</th><th>Felt</th><th>Type</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">No sessions yet.</p>'}
    </div>
    ${plan ? `<div class="pv-card print-only"><h2>Plan from ${esc(pl.start)}</h2><ol class="plan-list">${plan}</ol></div>` : ""}`;
}
RC.providerProgress = progressView;

function exportCsv(pt) {
  const cell = (v) => {
    if (v == null) return "";
    if (Array.isArray(v)) v = v.length && Array.isArray(v[0]) ? v.map(([k, x]) => `${k}=${x}`).join("; ") : v.join(" to ");
    let s = String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // spreadsheets would read these as formulas
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [CSV_COLS.join(",")].concat(db().sessions(pt.id).map((s) => CSV_COLS.map((c) => cell(s[c])).join(",")));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
  a.download = `reconnect-${pt.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${todayKey()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function mutatePlan(fn) { const pt = current(), pl = db().plan(pt.id); fn(pl); db().savePlan(pl); render(); }
function addItem(id) {
  const d = RC.exercise(id), def = d.defaults || {};
  mutatePlan((pl) => pl.days[UI.day].items.push({ exerciseId: id, reps: d.params && d.params.reps ? def.reps : null, level: def.level || 2, durationS: d.params && d.params.durationS ? def.durationS || d.params.durationS[0] : null }));
}

const pv = $("vProvider");
pv.addEventListener("click", (e) => {
  const sideBtn = e.target.closest("[id^=pvSide-]");
  if (sideBtn) { const p = current(), side = sideBtn.id.slice(7) === "left" ? "left" : "right"; if (p && p.side !== side) { db().savePatient(Object.assign({}, p, { side })); render(); } return; }
  const t = e.target;
  const pt = t.closest(".pt[data-id]");
  if (pt) { UI.patientId = pt.dataset.id; UI.day = 0; UI.safety = null; UI.pw = false; UI.msg = ""; render(); return; }
  const approve = t.closest(".pv-approve[data-id]");
  if (approve) {
    const id = approve.dataset.id, open = () => { UI.patientId = id; UI.search = ""; UI.day = 0; UI.safety = null; UI.msg = ""; render(); };
    // Local mode only: with the accounts server, everyone at the provider's facility is already listed.
    if (!cloud()) { db().addToProvider(id, me()); open(); }
    return;
  }
  if (t.closest("#pvAddPatient")) { UI.adding = true; UI.msg = ""; render(); $("pvNewName").focus(); return; }
  if (t.closest("#pvNewCancel")) { UI.adding = false; UI.msg = ""; render(); return; }
  if (t.closest("#pvPwOpen")) { UI.pw = true; render(); $("pvPw").focus(); return; }
  if (t.closest("#pvPwCancel")) { UI.pw = false; render(); return; }
  if (t.closest("#pvTabPlan")) { UI.tab = "plan"; render(); return; }
  if (t.closest("#pvTabProgress")) { UI.tab = "progress"; render(); return; }
  if (t.closest("#pvExportCsv")) { exportCsv(current()); return; }
  if (t.closest("#pvPrint")) { window.print(); return; }
  const day = t.closest(".calday[data-day]");
  if (day) { UI.day = +day.dataset.day; UI.safety = null; render(); return; }
  if (t.closest("#pvCopyWeek")) { const p = current(); db().savePlan(P.copyWeek(db().plan(p.id))); render(); return; }
  const pick = t.closest(".pick[data-id]");
  if (pick) {
    const d = RC.exercise(pick.dataset.id), p = current();
    if (d.safety && !(p.enabled || {})[d.id]) { UI.safety = d.id; render(); return; }
    addItem(d.id); return;
  }
  if (t.closest("#pvSafetyYes")) {
    const p = current(); p.enabled = Object.assign({}, p.enabled, { [UI.safety]: true }); db().savePatient(p);
    const id = UI.safety; UI.safety = null; addItem(id); return;
  }
  if (t.closest("#pvSafetyNo")) { UI.safety = null; render(); return; }
  const rm = t.closest(".item .remove");
  if (rm) { const i = +rm.closest(".item").dataset.index; mutatePlan((pl) => pl.days[UI.day].items.splice(i, 1)); }
});
pv.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "pvStart" && t.value) {
    const p = current(), old = db().plan(p.id);
    db().savePlan(old ? Object.assign(old, { start: t.value }) : P.emptyPlan(p.id, t.value));
    render(); return;
  }
  if (t.id === "pvRest") { mutatePlan((pl) => { pl.days[UI.day].rest = t.checked; }); return; }
  if (t.id && t.id.startsWith("pvEnable-")) { const p = current(); p.enabled = Object.assign({}, p.enabled, { [t.id.slice(9)]: t.checked }); db().savePatient(p); render(); return; }
  const row = t.closest(".item[data-index]");
  // picking a level picks that level's target too, so a target set in degrees goes back to the level's own
  if (row && t.name) {
    const i = +row.dataset.index;
    // a typed target: a whole number kept inside the exercise's range; empty (or 0) = the level's own
    const typed = (it) => { const d = RC.exercise(it.exerciseId), r = d && d.typedDeg, v = Math.round(Number(t.value)); return !t.value.trim() || !(v > 0) ? 0 : Math.min(r.max, Math.max(r.min, v)); };
    mutatePlan((pl) => { const it = pl.days[UI.day].items[i]; it[t.name] = t.type === "number" ? typed(it) : Number(t.value); if (t.name === "level") delete it.deg; });
  }
});
pv.addEventListener("input", (e) => {
  if (e.target.id === "pvSearch") { UI.search = e.target.value; $("pvPatients").innerHTML = renderPatientList(current()); return; }
  if (e.target.id !== "pvPickQ") return;
  UI.q = e.target.value; $("pvPick").innerHTML = renderPicker();
});
pv.addEventListener("submit", async (e) => {
  if (e.target.id === "pvPwForm") {
    e.preventDefault();
    const pw = $("pvPw").value, msg = $("pvPwMsg");
    if (pw.length < 8) { msg.textContent = "Use at least 8 characters."; return; }
    msg.textContent = "Saving…";
    try { await RC.cloud.setPassword(current(), pw); UI.pw = false; render(); UI.msg = ""; }
    catch (err) { msg.textContent = err.message; }
    return;
  }
  if (e.target.id !== "pvNewForm") return;
  e.preventDefault();
  const name = $("pvNewName").value.trim(); if (!name) return;
  if (!cloud()) {
    const p = db().createPatient({ name, side: $("pvNewSide").value, providerId: me() });
    UI.adding = false; UI.patientId = p.id; render(); return;
  }
  const username = $("pvNewUser").value.trim().toLowerCase(), password = $("pvNewPass").value;
  const say = (m) => { UI.msg = m; const el = $("pvNewMsg"); el.textContent = m; el.hidden = !m; };
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return say("Usernames are 3 to 30 letters or numbers (dots, dashes and underscores are fine too).");
  if (password.length < 8) return say("Use a password of at least 8 characters.");
  if (UI.busy) return;
  UI.busy = true; $("pvNewSave").disabled = true; say("");
  try { const id = await RC.cloud.addPatient({ name, side: $("pvNewSide").value, username, password }); UI.adding = false; UI.patientId = id; UI.msg = ""; render(); }
  catch (err) { say(err.message); if ($("pvNewSave")) $("pvNewSave").disabled = false; }
  finally { UI.busy = false; }
});

RC.provider = { render, ui: UI };
})();
