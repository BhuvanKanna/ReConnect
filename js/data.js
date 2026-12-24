// Storage for accounts (providers, patients), plans, sessions and who is signed in, plus a sample data set
// used only by the tests (the app starts empty). Pure over an injected store,
// so it runs in the browser (RC.data) and under the Node unit tests.
(function (root, factory) {
  const plan = typeof module === "object" && module.exports ? require("./plan.js") : root.RC.plan;
  const api = factory(plan);
  if (typeof module === "object" && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).data = api;
})(typeof self !== "undefined" ? self : this, function (plan) {
  "use strict";
  const K = { patients: "mend.patients", plans: "mend.plans", log: "mend.log", demo: "mend.demo", session: "mend.session", providers: "mend.providers", demoCleared: "mend.demoCleared" };
  // The demo patients the app used to seed; removed once from browsers that still have them (Dec 2026).
  const DEMO_IDS = ["p_bhuvan", "p_argye"];
  const MAX_SESSIONS = 2000;
  const NAMES = { lift: "Lantern Lift", pour: "Pour the Tea", lock: "Combination Lock", maze: "Tilt Maze", sort: "Sort It", simon: "Memory Moves",
    pairs: "Card Pairs", wiper: "Wrist Wiper", trail: "Trail Connect", cancel: "Cancel It", reach: "Reach Targets" };
  // Pen Grip Drawing went in December 2026: holding a pencil is practised as Tripod Pinch. Also in December, with the
  // camera leg exercises: Toes Up Hold is now Foot Lift (which holds longer at the higher levels) and Heel-Toe Rock is Ankle
  // Pumps (the same toes up, toes down). Clamshells, Heel Slides and Straight Leg Raise came back as camera exercises of
  // their own, so they are no longer switched to Side-Lying Leg Lift and Knee Straighten.
  // Exercises removed in October 2026 because they repeated another's phone movement, and the one kept.
  const REPLACED = {
    pengrip: "tripod", toeshold: "foottilt", heeltoe: "anklepump",
    shelf: "lift", comb: "lift", curl: "lift", zipper: "lift", bowl: "lift", wandlift: "lift", ladder: "lift",
    lever: "pressdown", torch: "drawbridge", wallslide: "drawbridge", griphold: "drawbridge", curtains: "gate",
    slide: "gate", cointurn: "key", doorknob: "key", pancake: "key", nose: "wristbend", hitchhike: "wristbend",
    hammer: "paint", wave: "paint", cardflip: "pour", hourglass: "pour", pages: "pour", pingpong: "jar",
    flag: "jar", screw: "jar", boltpinch: "jar", wring: "jar", brushteeth: "tennis", whisk: "tennis",
    bulb: "tennis", rainbow: "moon", kite: "moon", plane: "moon", conductor: "fruit", eggs: "fruit",
    goalie: "fruit", bike: "sail", thermostat: "spotlight", radio: "lock", faucet: "lock", apples: "reach",
    blocks: "reach", cupstack: "reach", groceries: "reach", balloons: "reach", flies: "reach", dots: "reach",
    window: "reach", roller: "reach", stars: "reach", flashlight: "reach", shapes: "trace", letters: "trace",
    clockreach: "quickreach", swim: "wristcircle", reel: "wristcircle", seatbelt: "water", pinchhold: "steady",
    darts: "bowling", freethrow: "bowling", toss: "bowling", cast: "bowling", frisbee: "bowling",
    golf: "bowling", bandrow: "push", jab: "push", ringbell: "push", saw: "push", row: "push", sanding: "push",
    passhands: "push", flick: "push", liftplace: "push", salt: "shake", maracas: "shake", standreach: "floor",
    turnaround: "crossreach", pelvictilt: "rock", lookback: "twist", header: "slalom", followsway: "slalom",
    hipcircles: "trunkcircle", conereach: "lean", onelegstand: "balance", tandem: "balance",
    marchstand: "march", stepups: "march", sidesteps: "march", backsteps: "march", wallsit: "kneelift",
    bridgehold: "kneelift",
  };
  const OLD_DEMO = { p_ruth: { name: "Ruth A.", to: "p_bhuvan", rename: "Bhuvan K." }, p_james: { name: "James O.", to: "p_argye", rename: "Basant K." }, p_mei: { name: "Mei L.", to: null } };
  const item = (exerciseId, reps = 10, level = 2) => ({ exerciseId, reps, level, durationS: null });

  // Small deterministic random so the demo looks the same every time.
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function seedData(now) {
    const today = plan.dateKey(now), rand = rng(7);
    const patients = [
      { id: "p_bhuvan", name: "Bhuvan K.", side: "right", enabled: { sit2stand: false, balance: false } },
      { id: "p_argye", name: "Basant K.", side: "left", enabled: { sit2stand: false, balance: false } },
    ];
    // A week mixing arm, wrist and brain work; brain exercises are assigned by level only (no reps).
    const week = [[item("lift"), item("pairs", null, 1)], [item("pour"), item("trail", 1, 1)], [item("reach"), item("wiper")], [item("lift"), item("cancel", 1, 1)], [item("pour"), item("pairs", null, 1), item("wiper")], "rest", "rest"];
    const bhuvan = plan.emptyPlan("p_bhuvan", plan.addDays(today, -11));
    bhuvan.days.forEach((d, i) => { const w = week[i % 7]; if (w === "rest") d.rest = true; else d.items = w.map((x) => Object.assign({}, x)); });
    const argye = plan.emptyPlan("p_argye", plan.addDays(today, -4));
    argye.days.forEach((d) => { d.items = [item("lift", 10, 1), item("pour", 10, 1)]; });

    const sessions = [];
    const at = (key, hour, min) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, hour, min).toISOString(); };
    function session(patientId, side, id, key, hour, min, it, liftPeak) {
      const level = it ? it.level : 2, reps = it ? it.reps : 10, motion = ["lift", "pour", "reach", "wiper"].includes(id);
      return {
        at: at(key, hour, min), id, name: NAMES[id], movement: "", side, targetDeg: { 1: 15, 2: 30, 3: 45 }[level],
        reps: reps == null ? (id === "pairs" ? 6 : 1) : reps, goal: reps == null ? (id === "pairs" ? 6 : 1) : reps, targetReps: reps, level, seconds: Math.round(90 + rand() * 110), input: motion ? "phone" : "mouse",
        pitch: id === "lift" ? [-3, liftPeak] : [-4, Math.round(8 + rand() * 14)], roll: [Math.round(-10 - rand() * 18), Math.round(10 + rand() * 18)],
        peaksPerRep: +(2.1 + rand() * 1.3).toFixed(1), activeS: Math.round(40 + rand() * 60), extra: [], patientId, completed: true, seed: true,
      };
    }
    function day(p, patient, i, ids, extras) {
      const key = plan.addDays(p.start, i), peak = 32 + Math.round((9 * i) / 10), list = [];
      const itemOf = (id) => p.days[i].items.find((x) => x.exerciseId === id) || p.days.flatMap((d) => d.items).find((x) => x.exerciseId === id);
      ids.forEach((id, k) => list.push(session(patient.id, patient.side, id, key, 10, k * 25, itemOf(id), peak)));
      (extras || []).forEach((id, k) => list.push(session(patient.id, patient.side, id, key, 17, k * 25, itemOf(id), peak)));
      const { assignedAt } = plan.matchDay(plan.itemsFor(p, key), list);
      // How each one felt, so the demo shows the check-in: mostly "just right", now and then easy or hard.
      list.forEach((s) => { s.assigned = assignedAt.has(s.at); s.feel = ["ok", "easy", "ok", "hard", "ok"][sessions.length % 5]; sessions.push(s); });
    }
    const bhuvanDays = { 0: [["lift", "pairs"], ["trail"]], 1: [["pour", "trail"]], 2: [["reach"]], 3: [["lift", "cancel"], ["pairs"]], 4: [["pour", "pairs", "wiper"]],
      6: [[], ["lift"]], 7: [["lift", "pairs"]], 9: [["reach", "wiper"], ["cancel"]], 10: [["lift", "cancel"]] }; // day 8 missed, day 2 partly
    for (const [i, [ids, extras]] of Object.entries(bhuvanDays)) day(bhuvan, patients[0], +i, ids, extras);
    day(argye, patients[1], 0, ["lift", "pour"]); day(argye, patients[1], 1, ["lift"]);
    sessions[sessions.length - 1].feel = "hurt"; // Basant's last lift hurt: the provider view flags it
    return { patients, plans: { p_bhuvan: bhuvan, p_argye: argye }, sessions };
  }

  function createData(store, now) {
    const mem = {};
    const get = (k, d) => { let v; try { v = store.get(k, undefined); } catch (_) { v = undefined; } if (v === undefined) v = mem[k]; return v === undefined ? d : v; };
    const set = (k, v) => { mem[k] = v; try { store.set(k, v); } catch (_) {} };
    const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
    const log = () => { const l = get(K.log, []); return Array.isArray(l) ? l : []; };
    const validPatients = (p) => Array.isArray(p) && p.length > 0 && p.every((x) => x && x.id && x.name);
    const demo = () => Object.assign({ role: "patient", patientId: null }, get(K.demo, {}));
    // Who is signed in: { role: "patient", patientId } or { role: "provider", providerId }, or null.
    function session() {
      const s = get(K.session, null);
      if (!s || (s.role !== "patient" && s.role !== "provider")) return null;
      if (s.role === "patient" && !patients().some((p) => p.id === s.patientId)) return null;
      if (s.role === "provider" && !providers().some((p) => p.id === s.providerId)) return null;
      return s;
    }
    const signIn = (s) => set(K.session, s);
    const signOut = () => set(K.session, null);

    function patients() { const p = get(K.patients, null); return validPatients(p) ? p : []; }
    function providers() { const p = get(K.providers, []); return Array.isArray(p) ? p.filter((x) => x && x.id && x.email) : []; }
    const findProvider = (email) => providers().find((p) => p.email === String(email || "").trim().toLowerCase()) || null;
    // Adds a provider account; returns it, or null if that email is taken.
    function createProvider({ name, email, passHash, salt }) {
      email = String(email || "").trim().toLowerCase();
      if (!email || findProvider(email)) return null;
      const p = { id: "pr_" + now().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36), name: String(name || "").trim(), email, passHash, salt };
      set(K.providers, providers().concat([p]));
      return p;
    }
    // Adds a patient account. From a provider's "Add patient" (providerId given) it goes straight onto that
    // provider's list; from the patient's own sign-up it waits in every provider's "New sign-ups".
    function createPatient({ name, side, providerId }) {
      name = String(name || "").trim();
      const id = "p_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + now().getTime().toString(36);
      const p = { id, name, side: side === "left" ? "left" : "right", enabled: { sit2stand: false, balance: false },
        providers: providerId ? [providerId] : [], createdAt: now().toISOString() };
      savePatient(p);
      return p;
    }
    // Which providers have a patient on their list. Patients saved before lists existed have none.
    const providersOf = (p) => (p && Array.isArray(p.providers) ? p.providers : []);
    // A provider's own patients.
    const patientsOf = (providerId) => patients().filter((p) => providersOf(p).includes(providerId));
    // Patient accounts no provider has added yet, newest first: the provider portal's "New sign-ups".
    const signups = () => patients().filter((p) => !providersOf(p).length).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    // Approve a sign-up (or share a patient): put them on this provider's list.
    function addToProvider(patientId, providerId) {
      const p = patients().find((x) => x.id === patientId);
      if (!p || !providerId || providersOf(p).includes(providerId)) return false;
      savePatient(Object.assign({}, p, { providers: providersOf(p).concat([providerId]) }));
      return true;
    }
    function savePatient(p) { const list = patients().filter((x) => x.id !== p.id); list.push(p); set(K.patients, list); }
    function plans() { const p = get(K.plans, {}); return p && typeof p === "object" ? p : {}; }
    function planOf(patientId) { return plans()[patientId] || null; }
    function savePlan(p) { const all = plans(); all[p.patientId] = p; set(K.plans, all); }
    function sessions(patientId) { return log().filter((s) => !patientId || s.patientId === patientId).sort(byAt); }
    function addSession(s) { const l = log(); l.push(s); set(K.log, l.length > MAX_SESSIONS ? l.sort(byAt).slice(-MAX_SESSIONS) : l); }
    // Add to a saved session (such as how it felt); returns whether one was found.
    function updateSession(patientId, at, patch) {
      const l = log(), s = l.find((x) => x && x.patientId === patientId && x.at === at);
      if (!s) return false;
      Object.assign(s, patch); set(K.log, l); return true;
    }

    // Sessions recorded before plans existed belong to the demo patient as "before plan" history.
    function migrate() {
      renameDemo();
      renameArgye();
      replaceRemoved();
      const l = log();
      if (!l.some((s) => !s.patientId)) return;
      set(K.log, l.map((s) => (s.patientId ? s : Object.assign({}, s, { patientId: "p_bhuvan", assigned: false, completed: true, legacy: true }))));
    }
    // Saved plans and sessions may name a removed exercise: point them at the one that replaced it,
    // so assigned work stays assignable and past sessions still match their plan days.
    function replaceRemoved() {
      const pl = plans();
      let plansChanged = false;
      for (const p of Object.values(pl)) for (const d of (p && Array.isArray(p.days) ? p.days : [])) for (const it of (d && Array.isArray(d.items) ? d.items : [])) {
        if (it && REPLACED[it.exerciseId]) { it.exerciseId = REPLACED[it.exerciseId]; plansChanged = true; }
        if (it && it.reps && plan.realReps(it.exerciseId, it.reps) !== it.reps) { it.reps = plan.realReps(it.exerciseId, it.reps); plansChanged = true; }
      }
      if (plansChanged) set(K.plans, pl);
      const l = log();
      if (l.some((s) => s && REPLACED[s.id])) set(K.log, l.map((s) => (s && REPLACED[s.id] ? Object.assign({}, s, { id: REPLACED[s.id] }) : s)));
    }
    // The second demo patient was first called "Argye H."; browsers that saved that name get the new one.
    function renameArgye() {
      const list = get(K.patients, null);
      if (Array.isArray(list) && list.some((p) => p && p.id === "p_argye" && p.name === "Argye H.")) {
        set(K.patients, list.map((p) => (p && p.id === "p_argye" && p.name === "Argye H." ? Object.assign({}, p, { name: "Basant K." }) : p)));
      }
    }
    // The first demo had three patients (Ruth A., James O., Mei L.). Carry their plans and sessions
    // over to the current demo patients, and drop Mei's demo record.
    function renameDemo() {
      const list = get(K.patients, null);
      if (!Array.isArray(list) || !list.some((p) => p && OLD_DEMO[p.id] && p.name === OLD_DEMO[p.id].name)) return;
      const ids = {}; for (const [id, o] of Object.entries(OLD_DEMO)) if (list.some((p) => p && p.id === id && p.name === o.name)) ids[id] = o.to;
      const swap = (id) => (id in ids ? ids[id] : id);
      set(K.patients, list.filter((p) => ids[p.id] !== null).map((p) => (ids[p.id] ? Object.assign({}, p, { id: ids[p.id], name: OLD_DEMO[p.id].rename }) : p)));
      const pl = plans(), next = {};
      for (const [id, p] of Object.entries(pl)) if (swap(id) !== null) next[swap(id)] = Object.assign({}, p, { patientId: swap(p.patientId) });
      set(K.plans, next);
      set(K.log, log().filter((s) => swap(s.patientId) !== null).map((s) => (s.patientId in ids ? Object.assign({}, s, { patientId: ids[s.patientId] }) : s)));
      const d = demo(); if (d.patientId in ids) set(K.demo, Object.assign(d, { patientId: ids[d.patientId] }));
    }
    function writeSeed(opts) {
      const s = seedData(now());
      if (opts && opts.todayItems) {
        const i = plan.dayIndex(s.plans.p_bhuvan, plan.dateKey(now()));
        if (i >= 0) { s.plans.p_bhuvan.days[i].rest = false; s.plans.p_bhuvan.days[i].items = opts.todayItems.map((x) => Object.assign({}, x)); }
      }
      set(K.patients, s.patients);
      set(K.plans, s.plans);
      set(K.log, log().filter((x) => x.legacy).concat(s.sessions).sort(byAt));
    }
    // The app used to seed two demo patients (Bhuvan K., Basant K.) and a Patient | Provider switch.
    // It now starts empty: remove that demo data once, keeping any patients people added themselves.
    function clearDemo() {
      if (get(K.demoCleared, false)) return;
      const had = get(K.patients, null);
      if (Array.isArray(had)) set(K.patients, had.filter((p) => !(p && DEMO_IDS.includes(p.id))));
      const pl = plans(); let changed = false;
      for (const id of DEMO_IDS) if (pl[id]) { delete pl[id]; changed = true; }
      if (changed) set(K.plans, pl);
      const l = log();
      if (l.some((s) => s && DEMO_IDS.includes(s.patientId))) set(K.log, l.filter((s) => !(s && DEMO_IDS.includes(s.patientId))));
      set(K.demo, null);
      set(K.demoCleared, true);
    }
    function init() { migrate(); clearDemo(); }
    // Replace what this browser holds with what the accounts server sent (cloud mode). Sign-out passes
    // empty lists so the next person on a shared computer sees nothing.
    function load({ patients: pts, plans: pls, sessions: ss, providers: prs }) {
      set(K.patients, Array.isArray(pts) ? pts : []);
      set(K.plans, pls && typeof pls === "object" ? pls : {});
      set(K.log, Array.isArray(ss) ? ss.slice().sort(byAt) : []);
      set(K.providers, Array.isArray(prs) ? prs : []);
      // The server keeps plans as the provider saved them, so a plan made before an exercise was replaced can still
      // name it (a December plan with Pen Grip Drawing read "Not available in this version"). Switch it over here too.
      replaceRemoved();
    }
    // Sample patients, plans and sessions: for the tests only, never shown by the app on its own.
    function resetDemo(opts) { migrate(); set(K.demoCleared, true); writeSeed(opts); }

    return {
      patients, savePatient, createPatient, patientsOf, signups, addToProvider, plan: planOf, savePlan, sessions, addSession, updateSession, init, load, resetDemo,
      providers, findProvider, createProvider, session, signIn, signOut,
      clearSessions: (patientId) => set(K.log, log().filter((s) => s.patientId !== patientId || s.legacy)),
      role: () => { const s = session(); return s ? s.role : null; },
      // The patient whose exercises are shown: the signed-in patient.
      activePatientId: () => { const s = session(); return s && s.role === "patient" ? s.patientId : null; },
      // Sign in as a patient (used by the patient sign-in screen and the tests).
      setActivePatient: (id) => signIn({ role: "patient", patientId: id }),
    };
  }

  return { createData, seedData, KEYS: K };
});
