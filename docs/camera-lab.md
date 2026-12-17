# Camera lab (experimental)

Open `camera.html` (served over https or localhost). Not linked from the main app yet.

## Branches
- `feature/camera-pose`: one webcam, 33-point body tracking, joint angles, phone tilt overlaid on one clock, CSV/JSON export.
- `feature/camera-pose-dual`: everything above, plus the phone as a second camera and two-view fusion.

## How it works
- **Pose:** two models run side by side in the browser, each in its own worker. MediaPipe Pose Landmarker (`vendor/mediapipe/`) finds the person, says which joints are visible and estimates depth (3D). RTMPose-m (`vendor/rtmpose/`, run with ONNX Runtime Web on WebGPU, `js/rtm-worker.js`) then places the 17 main body joints in the picture inside MediaPipe's box; its positions replace MediaPipe's where it is confident. On 160 hand-labelled COCO photos RTMPose-m put joints 40% closer to the labelled position than MediaPipe heavy and cut joint-angle error from 11.0 to 8.0 degrees (`tools/pose-bench/`). Without WebGPU, MediaPipe runs alone. About 10 readings a second on an Intel Iris Xe laptop; the game glides between readings. Video is never uploaded or saved; only landmarks and angles are kept.
- **Skeleton display:** the skeleton is drawn on the very frame that was measured, not the live video, so the lines sit on the body even while it moves.
- **Arm raise:** measured in the picture (2D, where RTMPose is most precise) when you stand side-on to the camera, and in 3D otherwise; the status line suggests turning sideways.
- **Angles:** `js/bodypose.js`. Interior angle at the middle landmark of three (elbow, knee, hip, wrist, ankle), shoulder elevation, trunk lean (total / side / forward), segment inclinations. A joint with a landmark below 0.5 visibility is blank, never guessed. Hinge joints also report flexion (180 - interior).
- **Phone sync:** the phone stamps each motion message with its own clock. The smallest (arrival - sent) lately gives the clock offset; `SyncLog.estimateLag` then cross-correlates a phone angle against a joint angle to measure and remove the remaining delay.
- **Second camera (dual branch):** the phone runs the same model and sends only landmarks (`type:"pose"`) over the existing pairing link. `js/fusion.js` finds the rotation between the two views from the skeleton itself (Horn's method, averaged over ~60 frames, then locked), and averages each landmark per axis, trusting each camera less along its own depth axis. Cameras about 90 degrees apart help most.
- **Recording:** the CSV has one row per camera frame: fused joint angles, plus `camA_*` / `camB_*` per-view angles so the views can be compared.

## Limits
- With the phone used as a camera it can't also be a motion sensor on a limb. To overlay phone tilt *and* get a second camera angle you need a second device.
- Accuracy numbers from the unit tests use simulated noise; real accuracy needs a ground-truth comparison (goniometer, or a motion-capture rig).
- Each camera has its own capture-to-result latency (tens of ms) that isn't measured yet.
- Not a medical device.
