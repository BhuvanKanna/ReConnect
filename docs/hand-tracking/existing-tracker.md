# The hand tracker we already have

A desk gesture controller built in July 2026 for a separate personal project. It is a Python service on a home
computer, so it can't be dropped into ReConnect (a static website), but its lessons carry over. Its source is not in
this repo. This describes the deployed version, read on 2026-12-22.

## What it does

| Part | How |
| --- | --- |
| Model | MediaPipe Hands (Python package 0.10.14, the older `mp.solutions.hands` interface), full model, up to 2 hands, on the CPU |
| Confidence | 0.6 to find a hand, 0.5 to keep tracking it |
| Cameras | Two webcams, 1280x720 requested, capped at 15 fps; about 9 fps each was noted in July |
| Gestures | Pinch, point, peace, three, open, fist |
| Smoothing | Majority vote over the last 5 frames, per hand |
| Output | Gesture changes sent over a WebSocket, plus an annotated video stream |
| Two-camera 3D | Written, but **never switched on**: there is no calibration file, so each camera classifies alone and the results are merged |

## How it decides a gesture

- **Finger is straight** when its tip is at least 1.08 times as far from the wrist as its middle joint.
- **Pinch** when the thumb-to-index gap is under 0.30 of the palm length, or under 0.45 with another finger up.
- Then it counts straight fingers: 4 is open, 0 is a fist, and so on.

## What carries over

- **Measure from the wrist, not up the picture.** The first version called a finger straight when its tip was *higher*
  than its joint. That broke whenever the hand tilted. The wrist-distance test works at any rotation in the picture.
- **Divide by palm length,** so distance from the camera doesn't matter.
- **Smooth before acting.** Single-frame mistakes are common.
- **One tracker per camera.** The model object can't be shared between threads.

## What doesn't

- **Fixed thresholds.** They suit a healthy hand. A stroke patient who can only half open would never register "open".
- **2D distances.** They shrink when a finger points at the camera. Use the 3D world landmarks.
- **Named gestures.** Rehab needs how far and how many, not "peace sign".
- **Two calibrated cameras.** Too much setup for a patient at home.
- **5-frame voting at 9 fps.** That is over half a second of history, too slow for quick movements.

It was never tested for accuracy: there are no recorded error rates for its gestures.
