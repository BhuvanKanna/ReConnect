// Camera pose tracking in the browser (RC.Camera). MediaPipe Pose Landmarker runs on-device through WebAssembly:
// no video leaves the computer, and only landmarks and joint angles are kept. Needs js/bodypose.js first.
//
//   await RC.Camera.start({ video, canvas, model: "full", mirror: true });
//   RC.Camera.onFrame((f) => ...);   // f = { t, lm, world, angles }  (t in seconds, performance.now() clock)
//   RC.Camera.stop();
(() => {
"use strict";
const RC = (window.RC = window.RC || {});
const B = RC.Body;

const MODELS = { lite: "vendor/mediapipe/pose_landmarker_lite.task", full: "vendor/mediapipe/pose_landmarker_full.task" };
const abs = (p) => new URL(p, document.baseURI).href;

const Cam = {
  running: false, stream: null, landmarker: null, video: null, canvas: null, opts: {}, last: null, fps: 0,
  listeners: [], smoother: new B.PoseSmoother(1.2, 0.05), _raf: 0, _vfc: 0, _lastDetect: -1, _fpsT: 0, _fpsN: 0, _vision: null,
  onFrame(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; },
};

async function loadVision() {
  if (Cam._vision) return Cam._vision;
  Cam._vision = import(abs("vendor/mediapipe/vision_bundle.mjs"));
  return Cam._vision;
}

async function makeLandmarker(model) {
  const V = await loadVision();
  const files = await V.FilesetResolver.forVisionTasks(abs("vendor/mediapipe/wasm"));
  const make = (delegate) => V.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: abs(MODELS[model] || MODELS.full), delegate },
    runningMode: "VIDEO", numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { return await make("GPU"); } catch (_) { return make("CPU"); }
}

async function start(opts = {}) {
  if (Cam.running) await stop();
  Cam.opts = Object.assign({ model: "full", mirror: true, width: 1280, height: 720, smooth: true, deviceId: null }, opts);
  Cam.video = opts.video; Cam.canvas = opts.canvas;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("This browser has no camera access (needs https or localhost).");
  Cam.stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: Object.assign({ width: { ideal: Cam.opts.width }, height: { ideal: Cam.opts.height }, frameRate: { ideal: 30 } },
      Cam.opts.deviceId ? { deviceId: { exact: Cam.opts.deviceId } } : { facingMode: Cam.opts.facing || "user" }),
  });
  Cam.video.srcObject = Cam.stream; Cam.video.playsInline = true; Cam.video.muted = true;
  await Cam.video.play();
  if (!Cam.landmarker || Cam.loadedModel !== Cam.opts.model) {
    if (Cam.landmarker) { try { Cam.landmarker.close(); } catch (_) {} }
    Cam.landmarker = await makeLandmarker(Cam.opts.model); Cam.loadedModel = Cam.opts.model;
  }
  Cam.smoother.reset(); Cam.running = true; Cam._lastDetect = -1;
  loop();
  return Cam;
}

async function stop() {
  Cam.running = false;
  if (Cam._raf) cancelAnimationFrame(Cam._raf);
  if (Cam._vfc && Cam.video && Cam.video.cancelVideoFrameCallback) Cam.video.cancelVideoFrameCallback(Cam._vfc);
  Cam._raf = Cam._vfc = 0;
  if (Cam.stream) Cam.stream.getTracks().forEach((t) => t.stop());
  Cam.stream = null;
  if (Cam.video) Cam.video.srcObject = null;
  if (Cam.canvas) { const g = Cam.canvas.getContext("2d"); g.clearRect(0, 0, Cam.canvas.width, Cam.canvas.height); }
}

function loop() {
  const v = Cam.video;
  const tick = (now) => {
    if (!Cam.running) return;
    // Only run the model when the camera has produced a new frame.
    if (v.readyState >= 2 && v.currentTime !== Cam._lastDetect) { Cam._lastDetect = v.currentTime; process(typeof now === "number" ? now : performance.now()); }
    schedule();
  };
  const schedule = () => {
    if (v.requestVideoFrameCallback) Cam._vfc = v.requestVideoFrameCallback((now) => tick(now));
    else Cam._raf = requestAnimationFrame(tick);
  };
  schedule();
}

function process(nowMs) {
  const v = Cam.video;
  let res;
  try { res = Cam.landmarker.detectForVideo(v, performance.now()); } catch (e) { console.warn("pose:", e); return; }
  const t = nowMs / 1000;
  if (Cam._fpsT === 0) Cam._fpsT = t;
  Cam._fpsN++;
  if (t - Cam._fpsT >= 1) { Cam.fps = Cam._fpsN / (t - Cam._fpsT); Cam._fpsN = 0; Cam._fpsT = t; }

  let frame = null;
  if (res && res.landmarks && res.landmarks[0] && res.worldLandmarks && res.worldLandmarks[0]) {
    const norm = res.landmarks[0].map((p) => ({ x: p.x, y: p.y, z: p.z, v: p.visibility }));
    let world = res.worldLandmarks[0].map((p) => ({ x: p.x, y: p.y, z: p.z, v: p.visibility }));
    if (Cam.opts.smooth) world = Cam.smoother.apply(world, t);
    frame = { t, lm: norm, world, angles: B.jointAngles(world), width: v.videoWidth, height: v.videoHeight };
  } else Cam.smoother.reset();
  Cam.last = frame;
  draw(frame);
  for (const fn of Cam.listeners) { try { fn(frame, t); } catch (e) { console.error(e); } }
}

const DEG = (d) => (d == null ? "" : Math.round(d) + "°");
function draw(frame) {
  const c = Cam.canvas, v = Cam.video;
  if (!c) return;
  if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
  const g = c.getContext("2d"), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  if (!frame) return;
  const mir = Cam.opts.mirror, X = (p) => (mir ? 1 - p.x : p.x) * W, Y = (p) => p.y * H;
  const lm = frame.lm, show = (i) => lm[i] && (lm[i].v == null || lm[i].v >= B.MIN_VIS);
  const px = Math.max(2, W / 320);
  g.lineCap = "round"; g.lineWidth = px * 1.6;
  for (const [a, b] of B.BONES) {
    if (!show(a) || !show(b)) continue;
    const right = a % 2 === 0 && a > 10 || b % 2 === 0 && b > 10;
    g.strokeStyle = a >= 11 && b >= 11 && (a % 2) === (b % 2) ? (a % 2 ? "#4cc9f0" : "#ffb703") : "#cfd8dc"; // left blue, right amber, torso grey
    void right;
    g.beginPath(); g.moveTo(X(lm[a]), Y(lm[a])); g.lineTo(X(lm[b]), Y(lm[b])); g.stroke();
  }
  for (const i of B.BODY_POINTS) {
    if (!show(i)) continue;
    g.fillStyle = "#fff"; g.strokeStyle = "#111"; g.lineWidth = px * 0.6;
    g.beginPath(); g.arc(X(lm[i]), Y(lm[i]), px * 2.2, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  // Angle labels at each tracked joint.
  g.font = `600 ${Math.round(W / 55)}px system-ui, sans-serif`; g.textBaseline = "middle";
  for (const j of B.JOINTS) {
    const d = frame.angles[j.id];
    if (d == null || !Cam.opts.labels) continue;
    const p = lm[j.pts[1]], x = X(p) + px * 5, y = Y(p);
    const s = DEG(j.hinge ? frame.angles[j.id + "_flex"] : d);
    g.lineWidth = px; g.strokeStyle = "#000"; g.strokeText(s, x, y);
    g.fillStyle = "#fff"; g.fillText(s, x, y);
  }
}

Object.assign(Cam, { start, stop, MODELS });
RC.Camera = Cam;
})();
