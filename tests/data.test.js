// Unit tests for js/data.js (run: node --test "tests/*.test.js")
const test = require("node:test");
const assert = require("node:assert/strict");
const data = require("../js/data.js");
const plan = require("../js/plan.js");

const NOW = () => new Date(2026, 9, 17, 12, 0); // Sat 17 Oct 2026, noon

function memStore(init = {}) {
  const mem = Object.assign({}, init);
  return {
    mem,
    get: (k, d) => { try { return k in mem ? JSON.parse(mem[k]) : d; } catch (_) { return d; } },
    set: (k, v) => { mem[k] = JSON.stringify(v); },
  };
}

test("corrupt or missing storage falls back to the seed", () => {
  const D = data.createData(memStore({ "mend.patients": "{not json" }), NOW);
  D.ensureSeed();
  assert.deepEqual(D.patients().map((p) => p.name), ["Bhuvan K.", "Basant K."]);
  assert.equal(D.plan("p_bhuvan").start, "2026-10-06"); // 11 days before today
  assert.equal(D.plan("p_argye").start, "2026-10-13");
});

test("seeded Bhuvan has done, partly and missed days and some extras", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  const pr = plan.progress(D.plan("p_bhuvan"), D.sessions("p_bhuvan"), "2026-10-17");
  assert.equal(pr.strip[8], "missed");
  assert.equal(pr.strip[2], "partly");
  assert.ok(pr.daysDone >= 5);
  assert.ok(pr.extra >= 3);
  assert.ok(pr.range.first <= 33 && pr.range.last >= 40);
  const sessions = D.sessions("p_bhuvan");
  assert.ok(sessions.every((s, i) => i === 0 || sessions[i - 1].at <= s.at), "chronological");
  assert.ok(sessions.some((s) => s.assigned === false) && sessions.some((s) => s.assigned === true));
});

test("seeded plan mixes motion and brain exercises from the full library", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  const ids = new Set(D.plan("p_bhuvan").days.flatMap((d) => d.items.map((i) => i.exerciseId)));
  for (const id of ["lift", "pairs", "wiper", "pour", "trail", "cancel", "reach"]) assert.ok(ids.has(id), `plan includes ${id}`);
  const pairs = D.plan("p_bhuvan").days.flatMap((d) => d.items).find((i) => i.exerciseId === "pairs");
  assert.equal(pairs.reps, null, "rounds-free exercises are assigned without reps");
  const names = new Set(D.sessions("p_bhuvan").map((s) => s.name));
  assert.ok(names.has("Card Pairs") && names.has("Cancel It"), "seed sessions carry real exercise names");
});

test("legacy log entries are attributed to the demo patient as before-plan history", () => {
  const legacy = [{ at: "2026-09-01T10:00:00.000Z", id: "lift", name: "Lantern Lift", reps: 10, goal: 10, seconds: 80 }];
  const st = memStore({ "mend.log": JSON.stringify(legacy) });
  const D = data.createData(st, NOW);
  D.ensureSeed();
  const old = D.sessions("p_bhuvan").find((s) => s.at === legacy[0].at);
  assert.equal(old.legacy, true);
  assert.equal(old.assigned, false);
  assert.equal(old.completed, true);
  D.ensureSeed();
  assert.equal(D.sessions("p_bhuvan").filter((s) => s.at === legacy[0].at).length, 1, "not duplicated");
});

test("ensureSeed is idempotent and never overwrites provider edits", () => {
  const st = memStore();
  const D = data.createData(st, NOW);
  D.ensureSeed();
  const p = D.plan("p_new") || plan.emptyPlan("p_new", "2026-10-17");
  p.days[0].items = [{ exerciseId: "sort", reps: 6, level: 1, durationS: null }];
  D.savePlan(p);
  D.savePatient({ id: "p_new", name: "New P.", side: "left", enabled: { sit2stand: false, balance: false } });
  const n = D.sessions().length;
  const D2 = data.createData(st, NOW);
  D2.ensureSeed();
  assert.equal(D2.plan("p_new").days[0].items[0].exerciseId, "sort");
  assert.equal(D2.patients().length, 3);
  assert.equal(D2.sessions().length, n);
});

test("role and active patient persist with sensible defaults", () => {
  const st = memStore();
  const D = data.createData(st, NOW);
  D.ensureSeed();
  assert.equal(D.role(), "patient");
  assert.equal(D.activePatientId(), "p_bhuvan");
  D.setRole("provider"); D.setActivePatient("p_argye");
  const D2 = data.createData(st, NOW);
  assert.equal(D2.role(), "provider");
  assert.equal(D2.activePatientId(), "p_argye");
});

test("addSession appends and keeps the newest 2,000", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  for (let i = 0; i < 2100; i++) D.addSession({ at: `2026-10-17T12:${String(i % 60).padStart(2, "0")}:00.${String(i).padStart(4, "0")}Z`, id: "sort", patientId: "p_new", completed: true });
  assert.equal(D.sessions().length, 2000);
});

test("resetDemo can replace today's items for tests and clears today's sessions", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  const items = [{ exerciseId: "lift", reps: 6, level: 2, durationS: null }, { exerciseId: "pour", reps: 6, level: 2, durationS: null }];
  D.addSession({ at: new Date(2026, 9, 17, 9).toISOString(), id: "lift", patientId: "p_bhuvan", completed: true, reps: 10, level: 2 });
  D.resetDemo({ todayItems: items });
  assert.deepEqual(plan.itemsFor(D.plan("p_bhuvan"), "2026-10-17"), items);
  assert.equal(D.sessions("p_bhuvan").filter((s) => plan.sessionDay(s) === "2026-10-17").length, 0);
});

test("a store that throws on every call still works from memory", () => {
  const boom = () => { throw new Error("blocked"); };
  const D = data.createData({ get: boom, set: boom }, NOW);
  assert.doesNotThrow(() => D.ensureSeed());
  assert.equal(D.patients()[0].name, "Bhuvan K.");
  D.setRole("provider");
  assert.equal(D.role(), "provider");
});

test("clearSessions removes one patient's recorded sessions and keeps everyone else's", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  const bhuvanBefore = D.sessions("p_bhuvan").length;
  D.addSession({ at: "2026-10-17T11:00:00.000Z", id: "sort", patientId: "p_new", completed: true });
  D.clearSessions("p_new");
  assert.equal(D.sessions("p_new").length, 0);
  assert.equal(D.sessions("p_bhuvan").length, bhuvanBefore);
});

test("a log that is valid JSON but not a list reads as empty", () => {
  const D = data.createData(memStore({ "mend.log": "{}" }), NOW);
  assert.deepEqual(D.sessions(), []);
});

test("the first demo's patients carry over to the current demo names", () => {
  const old = data.seedData(NOW());
  const rename = { p_bhuvan: ["p_ruth", "Ruth A."], p_argye: ["p_james", "James O."] };
  const patients = old.patients.map((p) => Object.assign({}, p, { id: rename[p.id][0], name: rename[p.id][1] })).concat([{ id: "p_mei", name: "Mei L.", side: "right", enabled: {} }, { id: "p_own", name: "Own P.", side: "left", enabled: {} }]);
  const plans = { p_ruth: Object.assign({}, old.plans.p_bhuvan, { patientId: "p_ruth" }), p_james: Object.assign({}, old.plans.p_argye, { patientId: "p_james" }), p_mei: plan.emptyPlan("p_mei", "2026-10-17") };
  const log = old.sessions.map((s) => Object.assign({}, s, { patientId: rename[s.patientId][0] })).concat([{ at: "2026-10-17T09:00:00.000Z", id: "sort", patientId: "p_mei", completed: true }]);
  const st = memStore({ "mend.patients": JSON.stringify(patients), "mend.plans": JSON.stringify(plans), "mend.log": JSON.stringify(log), "mend.demo": JSON.stringify({ patientId: "p_james" }) });
  const D = data.createData(st, NOW);
  D.ensureSeed();
  assert.deepEqual(D.patients().map((p) => [p.id, p.name]).sort(), [["p_argye", "Basant K."], ["p_bhuvan", "Bhuvan K."], ["p_own", "Own P."]]);
  assert.equal(D.plan("p_bhuvan").patientId, "p_bhuvan");
  assert.equal(D.plan("p_mei"), null);
  assert.equal(D.sessions("p_bhuvan").length, old.sessions.filter((s) => s.patientId === "p_bhuvan").length);
  assert.equal(D.sessions("p_mei").length, 0);
  assert.equal(D.activePatientId(), "p_argye");
});

test("a saved demo patient named Argye H. is renamed Basant K.", () => {
  const old = data.seedData(NOW());
  const patients = old.patients.map((p) => (p.id === "p_argye" ? Object.assign({}, p, { name: "Argye H." }) : p));
  const D = data.createData(memStore({ "mend.patients": JSON.stringify(patients), "mend.plans": JSON.stringify(old.plans), "mend.log": JSON.stringify(old.sessions) }), NOW);
  D.ensureSeed();
  assert.deepEqual(D.patients().map((p) => p.name), ["Bhuvan K.", "Basant K."]);
});

test("saved plans and sessions move from a removed exercise to the one that replaced it", () => {
  const seeded = memStore();
  const first = data.createData(seeded, NOW);
  first.ensureSeed();
  const pl = first.plan("p_bhuvan");
  pl.days[0].items = [{ exerciseId: "shelf", reps: 6, level: 2, durationS: null }, { exerciseId: "pairs", reps: null, level: 1, durationS: null }];
  first.savePlan(pl);
  first.addSession({ at: Date.now(), id: "toss", name: "Bean Bag Toss", patientId: "p_bhuvan", completed: true });
  const D = data.createData(seeded, NOW);
  D.ensureSeed();
  assert.deepEqual(D.plan("p_bhuvan").days[0].items.map((x) => x.exerciseId), ["lift", "pairs"]);
  assert.equal(D.plan("p_bhuvan").days[0].items[0].reps, 6);
  const moved = D.sessions("p_bhuvan").find((s) => s.name === "Bean Bag Toss");
  assert.equal(moved.id, "bowling");
});

test("updateSession adds to one patient's saved session", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  D.addSession({ at: "2026-10-17T11:00:00.000Z", id: "sort", patientId: "p_new", completed: true });
  assert.equal(D.updateSession("p_bhuvan", "2026-10-17T11:00:00.000Z", { feel: "hard" }), false);
  assert.equal(D.updateSession("p_new", "2026-10-17T11:00:00.000Z", { feel: "hard" }), true);
  assert.equal(D.sessions("p_new")[0].feel, "hard");
});

test("the demo seed carries how sessions felt, with one that hurt for Basant", () => {
  const D = data.createData(memStore(), NOW);
  D.ensureSeed();
  assert.ok(D.sessions("p_bhuvan").every((s) => plan.FEELS.includes(s.feel)));
  assert.equal(D.sessions("p_argye").at(-1).feel, "hurt");
});
