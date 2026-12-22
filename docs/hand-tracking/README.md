# Webcam hand tracking: what to use for ReConnect

Researched 2026-12-22. **Built the same day** as recommended below: `js/hand-worker.js` (the worker),
`js/handmeasure.js` (openness, pinch gaps, the counter), `js/games/hand4.js` (the game), wired in `js/camera.js` and
`js/camtrack.js`. Built for Grip & Release, Fingertip Pinch, Key Pinch and a new Tripod Pinch, done with an empty hand,
and for the wrist exercises' hand direction. It has not yet been checked against a person counting from video (see
"Before patients rely on it"). Accuracy figures come from the linked papers.

- [existing-tracker.md](existing-tracker.md): the desk hand tracker we already have, and what carries over
- [options.md](options.md): every option compared, with licences
- [accuracy.md](accuracy.md): how accurate webcam hand tracking is, including after stroke, and how to test ours

## Which hand is which

The tracker's "Left"/"Right" name was checked in this app: with our unmirrored camera picture it is the patient's own
hand. A single reading can get it wrong, more so for a fist, so `HandMeasure.sideLock` follows one hand from reading to
reading and lets the names outvote it over about half a second.

## Recommendation

**Use MediaPipe Hand Landmarker, in its own worker, to count movements. Don't report finger angles as measurements.**

Why this one:

- It is the only strong option that runs in a plain web page, needs no install, and has a licence (Apache-2.0) that
  allows a commercial product.
- We already ship its code. `vendor/mediapipe/vision_bundle.cjs` (0.10.21) contains `HandLandmarker`; the only new
  file is the 7.8 MB model, `hand_landmarker.task`.
- It has been tried on stroke patients' hands, with moderate-to-high agreement with an infrared hand tracker.

Why counting and not angles: against a lab motion-capture system, webcam MediaPipe finger angles were off by 22.5° on
average, and by more than 40° at the ring finger's middle joint. Opening and closing is still easy to see at that
error; a range-of-motion number in a patient's record is not safe.

The more accurate 3D models (WiLoR, HaMeR and newer) need a graphics card, and the main ones are licensed for
non-commercial use only. They can't be the product.

## Which exercises it could help

All of these are in "Hand & fingers" and are counted today by the patient pressing Done.

| Exercise | What the camera would count | Fit |
| --- | --- | --- |
| Grip & Release | Hand closes, then opens | Best first one, **if done without the ball or towel**: the model's own notes rule out hands holding objects |
| Finger Curls | Fingers curl, then straighten | Good |
| Thumb Touches | Thumb tip nears each fingertip in turn | Try second. Fingertip contact is where MediaPipe is weakest |
| Finger Tap | Taps in the air | Possible, but the phone's touchscreen is already exact. Keep the phone |
| Fingertip Pinch, Key Pinch, Clothespins, Coins, Buttons, Putty Squeeze, Knife & Fork | – | Poor: the object and the other fingers hide the hand |

## How to build it

1. **Worker.** Copy the pattern in `js/pose-worker.js` with `HandLandmarker`, `runningMode: "VIDEO"`, `numHands: 1`.
   `detectForVideo()` blocks its thread, so it must not run on the page's main thread. Don't run the body models at
   the same time; hand exercises don't need them.
2. **Openness score.** From the 3D "world" landmarks, take each finger's tip-to-wrist distance divided by palm length
   (wrist to middle knuckle), then average the four fingers.
3. **Set the range per patient.** Ask for "open as far as you can" and "close as far as you can" first, and count a rep
   between, say, 30% and 70% of *that* range. Fixed thresholds would shut out people with a tight or weak hand. If the
   range is too small to tell from jitter, fall back to the Done button.
4. **Count with two thresholds** (one to close, one to open), so a hand trembling at the edge isn't counted twice.
   `js/cammoves.js` already counts full swings for Ankle Pumps and Heel Raises; send the same Done tap.
5. **Ignore bad frames.** No hand, or low confidence, means pause and show "Show me your hand", never a guess.
6. **Check left and right on our version.** Mirroring the picture swaps the labels. The newest MediaPipe docs say the
   label is the patient's own hand in an unmirrored picture; older versions documented it the other way round, so test
   0.10.21 with a real hand.
7. **Setup text.** Hand 60-80 cm from the camera, filling a good part of the picture, plain background, forearm
   resting, sleeves up, nothing in the hand.

Video stays on the computer, as with the body camera.

## Before patients rely on it

1. Time it on an ordinary laptop, with a 3D game running.
2. Compare its rep counts with a person counting from video, on healthy hands first, then with patients under a
   therapist. Agree the pass mark beforehand.
3. Look at tight, clenched hands separately. No study found measures how MediaPipe does on them.
4. Showing angles would need its own goniometer study: see [accuracy.md](accuracy.md).
