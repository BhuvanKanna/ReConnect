# How accurate is webcam hand tracking?

**Short answer: good enough to see a hand open and close, not good enough to measure a finger's angle.** Results swing
widely with the camera angle, speed, and whether the hand is still.

## MediaPipe against a reference

| Study | People | Compared with | Result |
| --- | --- | --- | --- |
| [Leap Motion 2 and MediaPipe, 2025](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12473350/) | 11 healthy | Vicon motion capture, hand moving | **22.5° average error**, worse when faster. Ring finger's middle joint over 40°. Weak correlation (0.45) |
| [Gu and others, 2026](https://doi.org/10.1177/00368504261460247) | 25 healthy, 34 patients | Goniometer, six held hand poses | 5.1° mean error **after a geometric correction**, which cut the knuckle and middle-joint error by 13.5°. Thumb and middle joint still need work |
| [Amprimo and others, 2024](https://arxiv.org/abs/2308.01088) | 10 healthy | OptiTrack motion capture | Timing very good. Opening and closing about 10% off in distance; **finger tapping well over 20% off**, worst when the fingertips touch |

The first two disagree because one measured a moving hand straight from the model, and the other measured held poses
with a correction on top. ReConnect's exercises are moving, so expect the first.

## After stroke

| Study | People | Result |
| --- | --- | --- |
| [Suwabe and others, 2024](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11274637/) | 40 stroke patients, all recovery stages | Moderate-to-high agreement with an infrared hand tracker. Finger bend and speed rose with recovery stage. Wrong frames in 3 patients, against 9 for the infrared device |
| [Webcam hand-function severity, Dec 2026](https://www.mdpi.com/2076-3417/16/24/12636) | 20 patients, 10 unimpaired | Two webcams. Finger range and hand opening clearly separated severe from non-severe patients. The sorting model scored 0.79, or 0.64 under a stricter check. The raw points had sudden spikes that needed filtering |
| [Wagh and others, 2025](https://pubmed.ncbi.nlm.nih.gov/41291901/) | 7 stroke patients | Supports MediaPipe for reaching, but this is the *body* model, not fingers |
| [Review, 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13434098/) | – | Says MediaPipe has had limited validation in stroke |

**Gaps.** No study found compares MediaPipe finger angles with a goniometer in stroke patients, or measures how often
it fails on a tight, clenched hand. Those are the patients most likely to use these exercises.

## What this means for the app

| Show or save | OK? |
| --- | --- |
| Reps counted, time, pace | Yes, once checked against a person counting |
| "Opened a little further than last week" | Only if repeat sessions on the same hand prove steady enough |
| Finger angles in degrees | No |
| Strength, spasticity | No: a camera can't see them |

## Testing ours

**Rep counting (needed before launch).** Record people doing the exercise at slow, normal and fast speeds, in good and
poor light, at two distances. Two people count reps from the video without seeing the app's count. Report missed and
extra reps separately, by exercise and by how impaired the hand is, and how often the hand was lost.

**Angles (only if we ever want to show them).** Compare with a goniometer used by a trained therapist, in patients,
with the pass mark set beforehand. Report the average error, the spread (Bland-Altman limits) and repeat-visit
agreement for each joint. Turn the hand side-on for the finger's middle joint. A therapist's goniometer varies too, so
measure that with two therapists.
