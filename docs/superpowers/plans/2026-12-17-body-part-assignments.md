# Body-part assignments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Providers assign exercises grouped by body part with medical names; patients see only today's
assigned exercises; a "Try the demo" mode opens the full library with nothing saved.

**Architecture:** A new `js/bodyparts.js` tags every exercise with a body part (`RC.PARTS`, `RC.partOf`).
The provider picker, plan items and calendar chips read it; `js/patient.js` renders only today's items for a
signed-in patient and the full library only in demo mode (`RC.demoMode`, kept in sessionStorage so a reload
stays in the demo). `js/engine.js` skips saving sessions in demo mode.

**Tech Stack:** Plain browser scripts on `window.RC`, Playwright smoke test (Python), Node unit tests.

**Spec:** `docs/superpowers/specs/2026-12-17-body-part-assignments-design.md`

## Global Constraints

- Static site, no build step; new script tags go in `index.html` after the game files, before `js/plan.js`.
- Plan item shape stays `{ exerciseId, level, reps, durationS }`; server and `js/plan.js` unchanged.
- Body-part order and labels: Shoulder, Elbow, Forearm, Wrist, Hand & fingers, Neck, Trunk & core, Hip, Knee,
  Ankle & foot, Standing & balance, Therapy sessions, Visual scanning, Attention, Memory, Reasoning, Language.
- Medical name = the exercise's `movement`; short form (calendar chips) = text before the first " · ".

## Review Focus

- A patient with a plan but a rest day / no plan today: message, no exercise tiles, nothing playable.
- An assigned standing exercise the provider hasn't switched on: shown but disabled for the patient.
- Reloading in demo mode stays in demo; Exit demo returns to sign-in and records nothing.
- Every exercise (including ones added later) has a body part: smoke test fails otherwise.
- Provider search finds exercises by body part ("knee"), medical name and game name.

---

### Task 1: Body-part table

**Files:** Create `js/bodyparts.js`; Modify `index.html` (script tag); Test `tests/smoke_test.py`.

**Produces:** `RC.PARTS: [key, label][]` (order above); `RC.partOf(id) -> [key, label]`;
`RC.medName(def) -> string` (movement or name); `RC.medShort(def) -> string`.

- [ ] Smoke check: `RC.EXERCISES.every(d => RC.partOf(d.id))` and every part key is in `RC.PARTS`.
- [ ] Map all 126 ids (cognitive sections and `sessions` default from section; standing safety exercises
      → `balance`; mixed movements → primary moving part).

### Task 2: Provider picker by body part

**Files:** Modify `js/provider.js` (`renderPicker`, `itemRow`, `chipsFor`), `css/app.css`.

- [ ] Picker groups by `RC.PARTS`; each entry: medical name, part tag, game name; search matches name,
      movement, part label. Standing warning kept.
- [ ] Plan item rows and calendar chips lead with the medical name (chip: short form) and show the part tag.
- [ ] Smoke: searching "knee" lists Knee Straighten; picker entry shows its part tag.

### Task 3: Patient sees only today's exercises; demo mode

**Files:** Modify `js/patient.js`, `js/login.js`, `js/app.js`, `js/engine.js`, `css/app.css`,
`tests/smoke_test.py`, `tests/cloud_test.py`.

**Produces:** `RC.demoMode = { active() -> bool, start(), stop() }` (sessionStorage key `mend.demoMode`).

- [ ] Patient (not demo): `#library` shows "Today's exercises" tiles for today's items only, each with part
      tag and medical name; rest/no-plan shows a message; locked standing items disabled.
- [ ] Demo: welcome screen button `#loginDemo` "Try the demo"; full library with part tags, nothing locked;
      header shows "Demo" and `#signOut` reads "Exit demo"; Today bar replaced by a demo note; no progress panel.
- [ ] Engine: in demo, `record()` doesn't save; results note says "Demo: not saved."; feel answer not saved.
- [ ] Smoke test: free-play and family runs use demo mode; Today flow exits demo; checks that a patient
      with no plan sees no tiles and that demo sessions aren't saved.
- [ ] Run unit, cloud and smoke tests; update README/CLAUDE.md; commit and push.
