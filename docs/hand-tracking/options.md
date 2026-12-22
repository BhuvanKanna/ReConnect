# Webcam hand tracking options

Checked 2026-12-22. "Web page" means it can run in a patient's browser with nothing to install.

## Could go in the product

| Option | Gives | Web page | Licence | Verdict |
| --- | --- | --- | --- | --- |
| [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) | 21 points, 2D and 3D, left/right | Yes | Apache-2.0 | **Use this** |
| MediaPipe Gesture Recognizer | The same, plus named gestures | Yes | Apache-2.0 | Not needed: we want how far, not which sign |
| [RTMPose-m hand](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) | 21 points, 2D only | Yes, through ONNX Runtime Web (already in `vendor/ort/`); needs WebGPU to be quick | Code Apache-2.0; training photos mixed, check first | **Second choice.** Worth a benchmark if MediaPipe's points prove too rough |
| [micro-handpose](https://github.com/svenflow/micro-handpose) | MediaPipe's model, rewritten for WebGPU | Only with WebGPU | MIT | Watch. The author measures it 2-3x faster, but the project is very small (27 stars) |
| [Human](https://github.com/vladmandic/human) | Face, body and hands in one library | Yes | MIT | No gain over what we ship |

**MediaPipe details.** One model finds the palm, a second places the 21 points; in video it skips the first while
tracking holds. Google lists 17 ms on CPU and 12 ms on GPU, on a Pixel 6 phone. Newest web release is 1.5.0
(2026-12-18); we ship 0.10.21, which already has the hand tracker, so an upgrade isn't required and would need the
body and eye tracking retested. Google's [model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20(Lite_Full)%20with%20Fairness%20Oct%202021.pdf)
says it isn't suited to gloved hands or hands holding objects.

**RTMPose hand details.** 81.5% of points land within 20% of hand size on COCO-WholeBody-Hand, a hard set of everyday
photos. RTMPose beat MediaPipe for *bodies* in our own test (`tools/pose-bench/`); nobody has checked that for hands
here. Its training sets include FreiHAND, OneHand10K and Halpe, whose terms need checking before commercial use.

## More accurate, but not for the product

These rebuild a full 3D hand from one picture. They need a graphics card, and we'd have to send patients' video to a
server, which would break the app's promise that video stays on the computer.

| Option | Speed on a desktop graphics card | Joint error, egocentric test (mm) | Licence |
| --- | --- | --- | --- |
| [WiLoR](https://github.com/rolpotamias/WiLoR) (CVPR 2025) | 4.7 fps | 6.7 | **Non-commercial, no derivatives** |
| [HaMeR](https://github.com/geopavlakos/hamer) (CVPR 2024) | 4.6 fps | 9.5 | Depends on MANO: **non-commercial** |
| [SAM 3D Body](https://github.com/facebookresearch/sam-3d-body), hand part (Meta) | 10 fps | 8.3 | Meta's own SAM License: read before use |
| [FAH-S to FAH-H](https://arxiv.org/abs/2611.07711) (Nov 2026 preprint) | 101 to 27 fps | 5.3 to 4.1 | Not checked |
| MediaPipe, same test, for scale | not timed | 19.6 | Apache-2.0 |

All figures are from the [FAH preprint](https://arxiv.org/abs/2611.07711), whose author built FAH. The error is
measured after lining the two hands up, on video from head-worn cameras, so it shows the ranking and not what a laptop
webcam would give.

Others worth knowing: [GeoHand](https://arxiv.org/abs/2605.17354) (2026) reports 5.1 mm on FreiHAND, and
[Fast-HaMeR](https://arxiv.org/abs/2603.16444) (2026) makes HaMeR 1.5x faster for 0.4 mm more error.

**The MANO trap.** Many 3D hand models output the MANO hand shape. [MANO's licence](https://mano.is.tue.mpg.de/license.html)
bans use in a commercial product or service, whatever the model's own code licence says.

## Ruled out

| Option | Why |
| --- | --- |
| TensorFlow.js Handpose, Handsfree.js | Old; replaced by MediaPipe |
| Handtrack.js | Only draws a box around the hand |
| Leap Motion Controller 2 | More accurate than a webcam (14.8° against 22.5°), but patients would have to buy it |
| Depth cameras | Same problem |
| WebXR hand input | Needs a headset |
| Two webcams | Helps with hidden fingers, but needs a second camera and calibration |
