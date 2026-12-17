# Body-part assignments, today-only patient access, and a demo mode

Approved by Bhuvan in conversation, 2026-12-17.

## Why

Providers think in body parts and movements, not game names. Patients should do only what their provider
assigned, to avoid overworking, while the team still needs a way to try every exercise.

## Goals

- **Provider picker by body part.** Exercises are grouped by the body part they target (Shoulder, Elbow,
  Forearm, Wrist, Hand & fingers, Neck, Trunk & core, Hip, Knee, Ankle & foot, Standing & balance, Therapy
  sessions, then the cognitive areas). Each entry leads with the medical movement name (the existing
  `movement` field, e.g. "Shoulder flexion · arm raise"), shows a body-part tag, and the game name second.
  Assigned items and calendar chips use the medical name too.
- **Body part next to every exercise name**: provider picker, plan items, patient tiles, demo library.
- **Patients see only today's assigned exercises.** No full library. They choose the order; the day is
  done only when every assigned item is done. Finished items can be replayed (bonus practice). Rest day /
  no plan: a message, nothing to play.
- **"Try the demo"** on the sign-in screen: the full library (every exercise, standing ones included),
  no account, nothing saved. "Exit demo" returns to sign-in.

## Non-goals

- No change to the plan data model (items stay `{ exerciseId, level, reps, durationS }`), the server, or
  plan matching rules.
- Patients can't open other days' exercises (option A, chosen over "anything in the 30-day plan").

## Approaches

- **Body-part tag per exercise in one table (`js/bodyparts.js`)** — chosen. Explicit, reviewable, one place
  to fix a tag; the smoke test checks every exercise has one.
- Derive body part from the `movement` text by keywords — rejected: brittle ("Aim, then pour").
- Re-section the library itself — rejected: the sections drive files, guides and tests; too much churn.

For demo mode: a runtime flag (`RC.demo`) rather than a fake patient account — nothing to clean up, and
sessions are simply not recorded.

## Builder's calls

- The tag for mixed exercises is the primary moving part (e.g. Reach and Turn → Shoulder); cognitive
  exercises keep their section (Sort It → Reasoning).
- The five standing exercises (safety-flagged) form "Standing & balance".
