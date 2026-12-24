// Unit tests for js/plan.js (run: node --test tests/)
const test = require("node:test");
const assert = require("node:assert/strict");
const plan = require("../js/plan.js");

const S = (id, reps, level, at, extra = {}) => Object.assign({ id, reps, level, seconds: 60, completed: true, at }, extra);
const LIFT = { exerciseId: "lift", reps: 10, level: 2, durationS: null };
const PAIRS = { exerciseId: "pairs", reps: null, level: 3, durationS: null };

function planWith(start, dayItems) {
  const p = plan.emptyPlan("p1", start);
  dayItems.forEach((items, i) => { if (items === "rest") p.days[i].rest = true; else p.days[i].items = items; });
  return p;
}

test("dateKey uses local time and addDays crosses months", () => {
  assert.equal(plan.dateKey(new Date(2026, 9, 17, 23, 59)), "2026-10-17");
  assert.equal(plan.addDays("2026-10-30", 3), "2026-11-02");
  assert.equal(plan.addDays("2026-11-02", -3), "2026-10-30");
});

test("emptyPlan has 30 working days with no items", () => {
  const p = plan.emptyPlan("p1", "2026-10-06");
  assert.equal(p.days.length, 30);
  assert.ok(p.days.every((d) => d.rest === false && d.items.length === 0));
  assert.equal(plan.dayIndex(p, "2026-10-06"), 0);
  assert.equal(plan.dayIndex(p, "2026-11-04"), 29);
  assert.equal(plan.dayIndex(p, "2026-11-05"), -1);
  assert.equal(plan.dayIndex(p, "2026-10-05"), -1);
});

test("matchDay fills items in order and counts repeats as extra", () => {
  const r = plan.matchDay([LIFT, PAIRS], [S("lift", 10, 2, "a"), S("lift", 10, 2, "b"), S("pairs", 0, 3, "c")]);
  assert.deepEqual(r.done, [true, true]);
  assert.deepEqual([...r.assignedAt].sort(), ["a", "c"]);
});

test("a session below the assigned reps or level does not tick the goal", () => {
  assert.deepEqual(plan.matchDay([LIFT], [S("lift", 6, 2, "a")]).done, [false]);
  assert.deepEqual(plan.matchDay([LIFT], [S("lift", 10, 1, "a")]).done, [false]);
  assert.deepEqual(plan.matchDay([LIFT], [S("lift", 10, 2, "a", { completed: false })]).done, [false]);
});

test("sessions that count rounds (not reps) match by the reps setting they were played at", () => {
  const maze = { exerciseId: "maze", reps: 10, level: 2, durationS: null };
  assert.deepEqual(plan.matchDay([maze], [S("maze", 3, 2, "a", { targetReps: 10 })]).done, [true]);
  assert.deepEqual(plan.matchDay([maze], [S("maze", 2, 2, "a", { targetReps: 6 })]).done, [false]);
  // plans from before the choice became the real number of mazes: 10 meant 3
  assert.equal(plan.realReps("maze", 10), 3); assert.equal(plan.realReps("lift", 10), 10);
  assert.deepEqual(plan.matchDay([maze], [S("maze", 3, 2, "a", { targetReps: 3 })]).done, [true]);
});

test("guided items need about the assigned duration", () => {
  const item = { exerciseId: "putty", reps: null, level: 1, durationS: 120 };
  assert.deepEqual(plan.matchDay([item], [S("putty", 0, 1, "a", { seconds: 100 })]).done, [false]);
  assert.deepEqual(plan.matchDay([item], [S("putty", 0, 1, "a", { seconds: 110 })]).done, [true]);
});

test("today() reports next item and done state", () => {
  const p = planWith("2026-10-17", [[LIFT, PAIRS]]);
  const t1 = plan.today(p, "2026-10-17", [S("lift", 10, 2, "a")]);
  assert.equal(t1.state, "progress");
  assert.equal(t1.doneCount, 1);
  assert.equal(t1.total, 2);
  assert.equal(t1.next.exerciseId, "pairs");
  assert.deepEqual(t1.items.map((i) => i.done), [true, false]);
  const t2 = plan.today(p, "2026-10-17", [S("lift", 10, 2, "a"), S("pairs", 0, 3, "b")]);
  assert.equal(t2.state, "done");
  assert.equal(t2.next, null);
});

test("rest day and outside-plan days", () => {
  const p = planWith("2026-10-17", [[LIFT], "rest"]);
  assert.equal(plan.today(p, "2026-10-18", []).state, "rest");
  assert.equal(plan.today(p, "2026-11-16", []).state, "none");
  assert.equal(plan.today(null, "2026-10-18", []).state, "none");
  assert.equal(plan.dayStatus(p, "2026-10-18", [], "2026-10-20"), "rest");
  assert.equal(plan.dayStatus(p, "2026-11-16", [], "2026-11-20"), "outside");
});

test("past day with nothing done is missed, with some done is partly", () => {
  const p = planWith("2026-10-17", [[LIFT, PAIRS], [LIFT], [LIFT], [LIFT]]);
  const sessions = [S("lift", 10, 2, "2026-10-17T10:00:00"), S("lift", 10, 2, "2026-10-18T10:00:00")];
  const day = (k) => plan.dayStatus(p, k, sessions.filter((s) => s.at.startsWith(k)), "2026-10-19");
  assert.equal(day("2026-10-17"), "partly");
  assert.equal(day("2026-10-18"), "done");
  assert.equal(day("2026-10-19"), "today");
  assert.equal(day("2026-10-20"), "future");
  assert.equal(plan.dayStatus(p, "2026-10-17", [], "2026-10-19"), "missed");
});

test("editing today's plan after a session recomputes the ticks", () => {
  const p = planWith("2026-10-17", [[LIFT, PAIRS]]);
  const sessions = [S("lift", 10, 2, "a")];
  p.days[0].items = [PAIRS]; // provider removed Lantern Lift after it was done
  const t = plan.today(p, "2026-10-17", sessions);
  assert.equal(t.items.length, 1);
  assert.equal(t.items[0].done, false);
  assert.equal(plan.matchDay(p.days[0].items, sessions).assignedAt.has("a"), false);
});

test("copyWeek repeats week 1 as independent copies", () => {
  const p = planWith("2026-10-17", [[LIFT], "rest", [PAIRS]]);
  const c = plan.copyWeek(p);
  assert.deepEqual(c.days[8], c.days[1]);
  assert.equal(c.days[8].rest, true);
  assert.deepEqual(c.days[23], c.days[2]);
  c.days[7].items[0].reps = 99;
  assert.equal(c.days[0].items[0].reps, 10);
  assert.equal(p.days[7].items.length, 0, "original plan is not mutated");
});

test("progress counts due days, done days, extras and lift range", () => {
  const p = planWith("2026-10-17", [[LIFT], [LIFT], "rest", [LIFT]]);
  const sessions = [
    S("lift", 10, 2, "2026-10-17T09:00:00", { pitch: [0, 32] }),
    S("lift", 10, 2, "2026-10-17T18:00:00", { pitch: [0, 35] }), // extra
    S("sort", 10, 2, "2026-10-18T09:00:00"),                    // extra, day 2 missed
    S("lift", 10, 2, "2026-10-20T09:00:00", { pitch: [0, 41] }),
  ];
  const r = plan.progress(p, sessions, "2026-10-21");
  assert.equal(r.daysDue, 3);   // days 0, 1, 3 (day 2 is rest)
  assert.equal(r.daysDone, 2);
  assert.equal(r.extra, 2);
  assert.equal(r.strip.length, 30);
  // day 4 has no items: a working day with nothing assigned is treated as rest
  assert.deepEqual(r.strip.slice(0, 5), ["done", "missed", "rest", "done", "rest"]);
  assert.deepEqual(r.range, { first: 32, last: 41 });
});

test("progress exposes which sessions filled plan items, recomputed after edits", () => {
  const p = planWith("2026-10-17", [[LIFT, PAIRS]]);
  const sessions = [S("lift", 10, 2, "2026-10-17T09:00:00"), S("pairs", 0, 3, "2026-10-17T09:30:00")];
  assert.ok(plan.progress(p, sessions, "2026-10-17").assigned.has("2026-10-17T09:00:00"));
  p.days[0].items = [PAIRS]; // provider removes Lantern Lift after it was done
  const r = plan.progress(p, sessions, "2026-10-17");
  assert.equal(r.assigned.has("2026-10-17T09:00:00"), false);
  assert.equal(r.assigned.has("2026-10-17T09:30:00"), true);
});

test("shoulder range ignores mouse-mode sessions", () => {
  const p = planWith("2026-10-17", [[LIFT]]);
  const sessions = [S("lift", 10, 2, "2026-10-17T09:00:00", { pitch: [0, 30], input: "phone" }), S("lift", 10, 2, "2026-10-17T10:00:00", { pitch: [0, 58], input: "mouse" })];
  assert.deepEqual(plan.progress(p, sessions, "2026-10-17").range, { first: 30, last: 30 });
});

test("streak counts days in a row with a finished session, skipping rest days and an empty today", () => {
  const p = planWith("2026-10-01", [[LIFT], [LIFT], "rest", [LIFT], [LIFT], [LIFT]]);
  const at = (d) => `2026-10-0${d}T15:00:00`;
  const ss = [S("lift", 10, 2, at(1)), S("lift", 10, 2, at(2)), S("lift", 10, 2, at(4)), S("lift", 10, 2, at(5))];
  // Oct 3 is a rest day, so 1, 2, 4, 5 are one run; today (Oct 6) has nothing yet and doesn't break it.
  assert.equal(plan.streak(p, ss, "2026-10-06"), 4);
  assert.equal(plan.streak(p, ss.concat(S("lift", 10, 2, at(6))), "2026-10-06"), 5);
  // A missed working day ends the run.
  assert.equal(plan.streak(p, ss.slice(0, 3), "2026-10-06"), 0);
  // Stopped-early sessions don't count; no plan means only active days count.
  assert.equal(plan.streak(null, [S("lift", 10, 2, at(5), { completed: false })], "2026-10-05"), 0);
  assert.equal(plan.streak(null, [S("lift", 10, 2, at(4)), S("lift", 10, 2, at(5))], "2026-10-05"), 2);
});

test("bests sums each exercise, its first and best movement range (phone only) and how it felt", () => {
  const ss = [
    S("lift", 10, 2, "2026-10-01T10:00:00Z", { name: "Lantern Lift", input: "phone", pitch: [-2, 30], roll: [-5, 5], feel: "ok" }),
    S("lift", 10, 2, "2026-10-02T10:00:00Z", { name: "Lantern Lift", input: "mouse", pitch: [-40, 60], roll: [0, 0], feel: "hard" }),
    S("lift", 10, 2, "2026-10-03T10:00:00Z", { name: "Lantern Lift", input: "phone", pitch: [-3, 41], roll: [-4, 4], feel: "ok" }),
    S("lift", 10, 2, "2026-10-04T10:00:00Z", { name: "Lantern Lift", input: "phone", pitch: [0, 90], completed: false }),
    S("pairs", null, 1, "2026-10-05T10:00:00Z", { name: "Card Pairs", input: "mouse", feel: "nonsense" }),
  ];
  const b = plan.bests(ss);
  assert.deepEqual(b.map((x) => x.id), ["lift", "pairs"]);
  assert.equal(b[0].count, 3);
  assert.equal(b[0].firstRange, 32);
  assert.equal(b[0].bestRange, 44);
  assert.deepEqual(b[0].feels, { ok: 2, hard: 1 });
  assert.equal(b[1].bestRange, null);
  assert.deepEqual(b[1].feels, {});
});

test("a target set in degrees (Lantern Lift's 20°) is met by any session at that target or higher", () => {
  const item = { exerciseId: "lift", reps: 10, level: null, deg: 20, durationS: null };
  assert.equal(plan.meets(S("lift", 10, 0, "2026-12-22T10:00:00Z", { targetDeg: 20 }), item), true);
  assert.equal(plan.meets(S("lift", 10, 1, "2026-12-22T10:00:00Z", { targetDeg: 75 }), item), true);
  assert.equal(plan.meets(S("lift", 10, 0, "2026-12-22T10:00:00Z", { targetDeg: 15 }), item), false);
  // a 20° session doesn't fill a level 1 (75°) item
  assert.equal(plan.meets(S("lift", 10, 0, "2026-12-22T10:00:00Z", { targetDeg: 20 }), { exerciseId: "lift", reps: 10, level: 1, durationS: null }), false);
});

test("a target in degrees set by the provider counts instead of the level", () => {
  const KNEE = { exerciseId: "heelslide", reps: 10, level: 1, durationS: null, deg: 85 };
  assert.deepEqual(plan.matchDay([KNEE], [S("heelslide", 10, 2, "a", { targetDeg: 80 })]).done, [false]);
  assert.deepEqual(plan.matchDay([KNEE], [S("heelslide", 10, 1, "a", { targetDeg: 85 })]).done, [true]);
  // deg 0 means the level's own target
  assert.deepEqual(plan.matchDay([Object.assign({}, KNEE, { deg: 0, level: 2 })], [S("heelslide", 10, 1, "a", { targetDeg: 120 })]).done, [false]);
});
