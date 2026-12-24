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

test("corrupt storage is replaced by the sample data when the tests load it", () => {
  const D = data.createData(memStore({ "mend.patients": "{not json" }), NOW);
  D.resetDemo();
  assert.deepEqual(D.patients().map((p) => p.name), ["Bhuvan K.", "Basant K."]);
  assert.equal(D.plan("p_bhuvan").start, "2026-10-06"); // 11 days before today
  assert.equal(D.plan("p_argye").start, "2026-10-13");
});

test("seeded Bhuvan has done, partly and missed days and some extras", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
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
  D.resetDemo();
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
  D.resetDemo();
  const old = D.sessions("p_bhuvan").find((s) => s.at === legacy[0].at);
  assert.equal(old.legacy, true);
  assert.equal(old.assigned, false);
  assert.equal(old.completed, true);
  D.init();
  assert.equal(D.sessions("p_bhuvan").filter((s) => s.at === legacy[0].at).length, 1, "not duplicated");
});

test("init never overwrites provider edits", () => {
  const st = memStore();
  const D = data.createData(st, NOW);
  D.resetDemo();
  const p = D.plan("p_new") || plan.emptyPlan("p_new", "2026-10-17");
  p.days[0].items = [{ exerciseId: "sort", reps: 6, level: 1, durationS: null }];
  D.savePlan(p);
  D.savePatient({ id: "p_new", name: "New P.", side: "left", enabled: { sit2stand: false, balance: false } });
  const n = D.sessions().length;
  const D2 = data.createData(st, NOW);
  D2.init();
  assert.equal(D2.plan("p_new").days[0].items[0].exerciseId, "sort");
  assert.equal(D2.patients().length, 3);
  assert.equal(D2.sessions().length, n);
});

test("a new browser starts empty and signed out", () => {
  const D = data.createData(memStore(), NOW);
  D.init();
  assert.deepEqual(D.patients(), []);
  assert.deepEqual(D.providers(), []);
  assert.equal(D.session(), null);
  assert.equal(D.role(), null);
  assert.equal(D.activePatientId(), null);
});

test("patient and provider sign-in persist, and signing out forgets it", () => {
  const st = memStore();
  const D = data.createData(st, NOW);
  D.init();
  const pt = D.createPatient({ name: " Ana R. ", side: "left" });
  assert.equal(pt.name, "Ana R.");
  assert.deepEqual(pt.enabled, { sit2stand: false, balance: false });
  D.setActivePatient(pt.id);
  const D2 = data.createData(st, NOW);
  assert.equal(D2.role(), "patient");
  assert.equal(D2.activePatientId(), pt.id);
  const pr = D2.createProvider({ name: "Dr. Lee", email: " Lee@Clinic.org ", passHash: "h", salt: "s" });
  assert.equal(pr.email, "lee@clinic.org");
  assert.equal(D2.createProvider({ name: "Other", email: "lee@clinic.org", passHash: "x", salt: "y" }), null, "one account per email");
  assert.equal(D2.findProvider("LEE@clinic.org").id, pr.id);
  D2.signIn({ role: "provider", providerId: pr.id });
  assert.equal(data.createData(st, NOW).role(), "provider");
  assert.equal(D2.activePatientId(), null, "a provider is not a patient");
  D2.signOut();
  assert.equal(data.createData(st, NOW).session(), null);
});

test("self sign-ups wait for a provider; Add puts them on that provider's list only", () => {
  const D = data.createData(memStore(), NOW);
  D.init();
  const a = D.createProvider({ name: "A", email: "a@x.org", passHash: "h", salt: "s" });
  const b = D.createProvider({ name: "B", email: "b@x.org", passHash: "h", salt: "s" });
  const self = D.createPatient({ name: "Self S.", side: "right" });
  const added = D.createPatient({ name: "Added A.", side: "left", providerId: a.id });
  assert.deepEqual(D.signups().map((p) => p.id), [self.id]);
  assert.deepEqual(D.patientsOf(a.id).map((p) => p.id), [added.id]);
  assert.deepEqual(D.patientsOf(b.id), []);
  assert.equal(D.addToProvider(self.id, b.id), true);
  assert.equal(D.addToProvider(self.id, b.id), false, "not added twice");
  assert.deepEqual(D.patientsOf(b.id).map((p) => p.id), [self.id]);
  assert.deepEqual(D.signups(), []);
  D.savePatient({ id: "p_old", name: "Old O.", side: "right", enabled: {} }); // saved before provider lists
  assert.deepEqual(D.signups().map((p) => p.id), ["p_old"]);
});

test("a sign-in for an account that no longer exists reads as signed out", () => {
  const D = data.createData(memStore({ "mend.session": JSON.stringify({ role: "patient", patientId: "p_gone" }) }), NOW);
  assert.equal(D.session(), null);
});

test("addSession appends and keeps the newest 2,000", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
  for (let i = 0; i < 2100; i++) D.addSession({ at: `2026-10-17T12:${String(i % 60).padStart(2, "0")}:00.${String(i).padStart(4, "0")}Z`, id: "sort", patientId: "p_new", completed: true });
  assert.equal(D.sessions().length, 2000);
});

test("resetDemo can replace today's items for tests and clears today's sessions", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
  const items = [{ exerciseId: "lift", reps: 6, level: 2, durationS: null }, { exerciseId: "pour", reps: 6, level: 2, durationS: null }];
  D.addSession({ at: new Date(2026, 9, 17, 9).toISOString(), id: "lift", patientId: "p_bhuvan", completed: true, reps: 10, level: 2 });
  D.resetDemo({ todayItems: items });
  assert.deepEqual(plan.itemsFor(D.plan("p_bhuvan"), "2026-10-17"), items);
  assert.equal(D.sessions("p_bhuvan").filter((s) => plan.sessionDay(s) === "2026-10-17").length, 0);
});

test("a store that throws on every call still works from memory", () => {
  const boom = () => { throw new Error("blocked"); };
  const D = data.createData({ get: boom, set: boom }, NOW);
  assert.doesNotThrow(() => D.resetDemo());
  assert.equal(D.patients()[0].name, "Bhuvan K.");
  D.setActivePatient("p_argye");
  assert.equal(D.role(), "patient");
});

test("clearSessions removes one patient's recorded sessions and keeps everyone else's", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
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

test("the old demo patients and their data are removed once; patients people added stay", () => {
  const st = memStore();
  const seeded = data.createData(st, NOW);
  seeded.resetDemo();
  seeded.savePatient({ id: "p_own", name: "Own P.", side: "left", enabled: {} });
  seeded.addSession({ at: "2026-10-17T09:00:00.000Z", id: "sort", patientId: "p_own", completed: true });
  st.mem["mend.demo"] = JSON.stringify({ role: "patient", patientId: "p_bhuvan" });
  delete st.mem["mend.demoCleared"]; // a browser from before the demo was removed
  const D = data.createData(st, NOW);
  D.init();
  assert.deepEqual(D.patients().map((p) => p.id), ["p_own"]);
  assert.equal(D.plan("p_bhuvan"), null);
  assert.equal(D.plan("p_argye"), null);
  assert.deepEqual(D.sessions().map((s) => s.patientId), ["p_own"]);
  // Runs once: a patient later added with a demo id is not removed again.
  D.savePatient({ id: "p_bhuvan", name: "Bhuvan K.", side: "right", enabled: {} });
  data.createData(st, NOW).init();
  assert.equal(D.patients().length, 2);
});

test("the first demo's patient names are still carried over before the demo is removed", () => {
  const old = data.seedData(NOW());
  const patients = old.patients.map((p) => (p.id === "p_argye" ? Object.assign({}, p, { name: "Argye H." }) : p));
  const D = data.createData(memStore({ "mend.patients": JSON.stringify(patients), "mend.plans": JSON.stringify(old.plans), "mend.log": JSON.stringify(old.sessions), "mend.demoCleared": "true" }), NOW);
  D.init();
  assert.deepEqual(D.patients().map((p) => p.name), ["Bhuvan K.", "Basant K."]);
});

test("saved plans and sessions move from a removed exercise to the one that replaced it", () => {
  const seeded = memStore();
  const first = data.createData(seeded, NOW);
  first.resetDemo();
  const pl = first.plan("p_bhuvan");
  pl.days[0].items = [{ exerciseId: "shelf", reps: 6, level: 2, durationS: null }, { exerciseId: "pairs", reps: null, level: 1, durationS: null }];
  first.savePlan(pl);
  first.addSession({ at: Date.now(), id: "toss", name: "Bean Bag Toss", patientId: "p_bhuvan", completed: true });
  const D = data.createData(seeded, NOW);
  D.init();
  assert.deepEqual(D.plan("p_bhuvan").days[0].items.map((x) => x.exerciseId), ["lift", "pairs"]);
  assert.equal(D.plan("p_bhuvan").days[0].items[0].reps, 6);
  const moved = D.sessions("p_bhuvan").find((s) => s.name === "Bean Bag Toss");
  assert.equal(moved.id, "bowling");
});

test("plans the accounts server sends move from a removed exercise too (Pen Grip Drawing becomes Tripod Pinch)", () => {
  const D = data.createData(memStore(), NOW);
  const p = plan.emptyPlan("p_x", "2026-12-21");
  p.days[0].items = [{ exerciseId: "pengrip", reps: 10, level: 2, durationS: null }, { exerciseId: "grip", reps: 8, level: 1, durationS: null }];
  D.load({ patients: [{ id: "p_x", name: "Spero Patient", side: "right" }], plans: { p_x: p }, sessions: [{ at: 1, id: "pengrip", patientId: "p_x", completed: true }], providers: [] });
  assert.deepEqual(D.plan("p_x").days[0].items.map((x) => x.exerciseId), ["tripod", "grip"]);
  assert.equal(D.plan("p_x").days[0].items[0].reps, 10);
  assert.equal(D.sessions("p_x")[0].id, "tripod");
});

test("updateSession adds to one patient's saved session", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
  D.addSession({ at: "2026-10-17T11:00:00.000Z", id: "sort", patientId: "p_new", completed: true });
  assert.equal(D.updateSession("p_bhuvan", "2026-10-17T11:00:00.000Z", { feel: "hard" }), false);
  assert.equal(D.updateSession("p_new", "2026-10-17T11:00:00.000Z", { feel: "hard" }), true);
  assert.equal(D.sessions("p_new")[0].feel, "hard");
});

test("the demo seed carries how sessions felt, with one that hurt for Basant", () => {
  const D = data.createData(memStore(), NOW);
  D.resetDemo();
  assert.ok(D.sessions("p_bhuvan").every((s) => plan.FEELS.includes(s.feel)));
  assert.equal(D.sessions("p_argye").at(-1).feel, "hurt");
});

test("Dec 2026 leg merges: Toes Up Hold plans become Foot Lift, Heel-Toe Rock becomes Ankle Pumps, Clamshells stay", () => {
  const D = data.createData(memStore(), NOW);
  const p = plan.emptyPlan("p_x", "2026-12-21");
  p.days[0].items = ["toeshold", "heeltoe", "clamshell", "heelslide", "slr"].map((exerciseId) => ({ exerciseId, reps: 5, level: 2, durationS: null }));
  D.load({ patients: [{ id: "p_x", name: "Spero Patient", side: "right" }], plans: { p_x: p }, sessions: [{ at: 1, id: "toeshold", patientId: "p_x", completed: true }], providers: [] });
  assert.deepEqual(D.plan("p_x").days[0].items.map((x) => x.exerciseId), ["foottilt", "anklepump", "clamshell", "heelslide", "slr"]);
  assert.equal(D.sessions("p_x")[0].id, "foottilt");
});
