// Eye tracking with the computer's camera (RC.EyeTrack), for the eye movement exercises in js/games/eyes.js.
// MediaPipe Face Landmarker (vendor/mediapipe/face_landmarker.task) finds the face and both irises in each
// camera frame, on this computer. js/eyemath.js turns that into gaze numbers and, after calibration, a point on
// the stage. No video or picture leaves the computer or is saved; the exercise saves only its summary numbers.
//
//   await RC.EyeTrack.start()   asks for the camera and loads the model. Throws an Error whose .code is
//                               "insecure" (no camera API: needs https), "denied", "nocamera", "busy" or "model"
//   RC.EyeTrack.stop()          turns the camera off
//   RC.EyeTrack.last            the newest reading: { t (s), f, open, blink, face } or { t, face: null }
//   RC.EyeTrack.onSample(fn)    called with every reading; returns an unsubscribe function
//   RC.EyeTrack.setMap(map)     the calibration from RC.EyeMath.calibrate()
//   RC.EyeTrack.gaze()          the smoothed gaze point on the stage { x, y } (0 to 1), or null
//   RC.EyeTrack.raw()           the same without smoothing (for timing eye jumps)
(() => {
"use strict";
const RC = window.RC, M = RC.EyeMath;
const abs = (p) => new URL(p, document.baseURI).href;
const MODEL = "vendor/mediapipe/face_landmarker.task";

const E = {
  running: false, stream: null, video: null, landmarker: null, delegate: null, last: null, map: null, openBase: null,
  fps: 0, _vision: null, _raf: 0, _vfc: 0, _lastTs: -1, _listeners: [], _fx: M.OneEuro(1.0, 4), _fy: M.OneEuro(1.0, 4), _g: null, _r: null,
};

function fail(code, msg) { const e = new Error(msg); e.code = code; return e; }
async function makeLandmarker() {
  E._vision = E._vision || import(abs("vendor/mediapipe/vision_bundle.mjs"));
  const V = await E._vision;
  const files = await V.FilesetResolver.forVisionTasks(abs("vendor/mediapipe/wasm"));
  const make = (delegate) => V.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: abs(MODEL), delegate }, runningMode: "VIDEO", numFaces: 1,
    minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
  });
  try { const l = await make("GPU"); E.delegate = "GPU"; return l; } catch (_) { E.delegate = "CPU"; return make("CPU"); }
}

async function start() {
  if (E.running) return E;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw fail("insecure", "This browser has no camera access here (it needs https).");
  try {
    E.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  } catch (err) {
    const n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") throw fail("denied", "Camera permission was not given.");
    if (n === "NotFoundError" || n === "OverconstrainedError") throw fail("nocamera", "No camera was found.");
    if (n === "NotReadableError" || n === "AbortError") throw fail("busy", "The camera is in use by another app.");
    throw fail("nocamera", String((err && err.message) || err));
  }
  if (!E.video) {
    // Kept in the page (invisible) so browsers keep decoding frames; the exercise draws its own preview.
    E.video = document.createElement("video"); E.video.playsInline = true; E.video.muted = true; E.video.setAttribute("aria-hidden", "true");
    E.video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
    document.body.appendChild(E.video);
  }
  // A camera that zooms onto the face by itself would move the picture under the calibration: ask for it off.
  if (RC.CamFrame) await RC.CamFrame.turnOff(E.stream.getVideoTracks()[0]);
  E.video.srcObject = E.stream;
  try {
    await E.video.play();
    if (!E.landmarker) E.landmarker = await makeLandmarker();
  } catch (err) { stop(); throw fail("model", "The eye tracker could not start: " + String((err && err.message) || err)); }
  E.running = true; E.last = null; E._lastTs = -1; E._fx.reset(); E._fy.reset(); E._g = E._r = null;
  loop();
  return E;
}

function stop() {
  E.running = false;
  if (E._raf) cancelAnimationFrame(E._raf);
  if (E._vfc && E.video && E.video.cancelVideoFrameCallback) E.video.cancelVideoFrameCallback(E._vfc);
  E._raf = E._vfc = 0;
  if (E.stream) E.stream.getTracks().forEach((t) => t.stop());
  E.stream = null; E.last = null; E._g = E._r = null;
  if (E.video) E.video.srcObject = null;
}

let fpsN = 0, fpsT = 0;
function detect() {
  const v = E.video;
  if (!E.running || !v || v.readyState < 2) return;
  const ts = performance.now();
  if (v.currentTime === E._lastTs) return; // no new camera frame yet
  E._lastTs = v.currentTime;
  let res = null;
  try { res = E.landmarker.detectForVideo(v, ts); } catch (_) { return; }
  const t = ts / 1000, lm = res && res.faceLandmarks && res.faceLandmarks[0];
  const ft = lm ? M.features(lm, (v.videoWidth || 4) / (v.videoHeight || 3)) : null;
  let s;
  if (!ft) s = { t, face: null };
  else {
    const blink = M.isBlink(ft.open, E.openBase);
    s = { t, f: ft.f, open: ft.open, blink, face: ft.face };
    if (E.map && !blink) {
      const p = M.predict(E.map, ft.f);
      E._r = { x: p.x, y: p.y, t };
      E._g = { x: E._fx.filter(p.x, t), y: E._fy.filter(p.y, t), t };
    }
  }
  E.last = s;
  fpsN++; if (ts - fpsT > 1000) { E.fps = Math.round((fpsN * 1000) / (ts - fpsT)); fpsN = 0; fpsT = ts; }
  for (const fn of E._listeners) { try { fn(s); } catch (_) { /* a listener's bug shouldn't stop tracking */ } }
}
function loop() {
  if (!E.running) return;
  detect();
  if (E.video.requestVideoFrameCallback) E._vfc = E.video.requestVideoFrameCallback(loop);
  else E._raf = requestAnimationFrame(loop);
}

// A reading counts as fresh for a quarter of a second; after that the face is treated as lost.
const fresh = (p) => p && E.last && E.last.t - p.t < 0.25 && performance.now() / 1000 - p.t < 0.25;
Object.assign(E, {
  start, stop,
  supported: () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
  onSample(fn) { E._listeners.push(fn); return () => { E._listeners = E._listeners.filter((f) => f !== fn); }; },
  setMap(map, openBase) { E.map = map; E.openBase = openBase || null; E._fx.reset(); E._fy.reset(); },
  gaze: () => (fresh(E._g) ? { x: E._g.x, y: E._g.y } : null),
  raw: () => (fresh(E._r) ? { x: E._r.x, y: E._r.y } : null),
  seesFace: () => !!(E.last && E.last.face && performance.now() / 1000 - E.last.t < 0.5),
});
RC.EyeTrack = E;
})();
