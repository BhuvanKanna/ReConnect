// Camera pose tracking in the browser (RC.Camera). MediaPipe Pose Landmarker runs on-device through WebAssembly:
// no video leaves the computer, and only landmarks and joint angles are kept. Needs js/bodypose.js first.
//
//   await RC.Camera.start({ video, canvas, model: "heavy", mirror: true });
//   RC.Camera.onFrame((f, t) => ...);   // f = { t, lm, world, angles, angles2d } or null when nobody is in view
//   RC.Camera.stop();
//
// Accuracy and smoothness:
// - "heavy" is the most accurate model. If the computer can't run it at a usable rate, it steps down to "full".
// - Both the image points (what is drawn) and the 3D points (what angles come from) go through a One Euro
//   filter: steady when still, quick when moving.
// - Visibility has hysteresis, so a joint near the edge doesn't flicker in and out.
// - angles2d are measured in the picture itself (aspect-corrected). For a movement that happens across the
//   camera's view (not toward or away from it), these are more accurate than the 3D estimate.
(() => {
"use strict";
const RC = (window.RC = window.RC || {});
const B = RC.Body;

const MODELS = { lite: "vendor/mediapipe/pose_landmarker_lite.task", full: "vendor/mediapipe/pose_landmarker_full.task", heavy: "vendor/mediapipe/pose_landmarker_heavy.task" };
const STEP_DOWN = { heavy: "full", full: "lite" };
const abs = (p) => new URL(p, document.baseURI).href;
const VIS_ON = 0.65, VIS_OFF = 0.45;

const Cam = {
  running: false, stream: null, landmarker: null, video: null, canvas: null, opts: {}, last: null, fps: 0, model: null, delegate: null,
  listeners: [], decorate: null, smooth2d: new B.PoseSmoother(1.0, 6), smooth3d: new B.PoseSmoother(1.0, 4), visState: [],
  _raf: 0, _vfc: 0, _lastDetect: -1, _fpsT: 0, _fpsN: 0, _vision: null, _slow: 0,
  onFrame(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; },
};

function loadVision() { return (Cam._vision = Cam._vision || import(abs("vendor/mediapipe/vision_bundle.mjs"))); }

async function makeLandmarker(model) {
  const V = await loadVision();
  const files = await V.FilesetResolver.forVisionTasks(abs("vendor/mediapipe/wasm"));
  const make = (delegate) => V.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: abs(MODELS[model] || MODELS.full), delegate },
    runningMode: "VIDEO", numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.6,
  });
  try { const l = await make("GPU"); Cam.delegate = "GPU"; return l; } catch (_) { Cam.delegate = "CPU"; return make("CPU"); }
}
// Preferred: a worker runs the model so the game's frames are never blocked. Falls back to the main thread
// where workers can't run it.
function initWorker(model) {
  return new Promise((resolve, reject) => {
    if (!Cam.worker) {
      Cam.worker = new Worker(abs("js/pose-worker.js"));
      Cam.worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === "result") { Cam._busy = false; Cam._took = m.took; handle(m.landmarks, m.world, m.t); }
        else if (m.type === "ready" || m.type === "error") { const r = Cam._pending; Cam._pending = null; if (r) (m.type === "ready" ? r.resolve(m) : r.reject(new Error(m.message))); }
      };
      Cam.worker.onerror = (e) => { const r = Cam._pending; Cam._pending = null; if (r) r.reject(new Error(e.message || "worker failed")); };
    }
    Cam._pending = { resolve, reject };
    Cam.worker.postMessage({ type: "init", name: model, model: abs(MODELS[model] || MODELS.full), wasm: abs("vendor/mediapipe/wasm"), bundle: abs("vendor/mediapipe/vision_bundle.cjs") });
  });
}
async function useModel(model) {
  Cam._graceUntil = performance.now() + 30000; // until it's loaded; reset to a few seconds after below
  try { await useModelInner(model); } finally { Cam._graceUntil = performance.now() + 5000; }
}
async function useModelInner(model) {
  if (Cam.mode !== "main" && typeof Worker !== "undefined" && typeof createImageBitmap === "function") {
    if (Cam.model === model && Cam.mode === "worker") return;
    try { const r = await initWorker(model); Cam.model = model; Cam.mode = "worker"; Cam.delegate = r.delegate; return; }
    catch (e) { console.warn("pose worker unavailable, using the main thread:", e); if (Cam.worker) { Cam.worker.terminate(); Cam.worker = null; } Cam.mode = "main"; }
  }
  if (Cam.landmarker && Cam.model === model) return;
  const old = Cam.landmarker;
  Cam.landmarker = await makeLandmarker(model); Cam.model = model; Cam.mode = "main";
  if (old) { try { old.close(); } catch (_) {} }
}

async function start(opts = {}) {
  if (Cam.running) await stop();
  // maxHz: pose readings per second. 15 is plenty next to the phone's 50 a second, and leaves the GPU to the game.
  Cam.opts = Object.assign({ model: "heavy", mirror: true, width: 1280, height: 720, smooth: true, labels: true, deviceId: null, autoStepDown: true, maxHz: 15, guardFps: 40 }, opts);
  Cam.maxHz = Cam.opts.maxHz;
  Cam.video = opts.video; Cam.canvas = opts.canvas;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("This browser has no camera access (needs https).");
  Cam.stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: Object.assign({ width: { ideal: Cam.opts.width }, height: { ideal: Cam.opts.height }, frameRate: { ideal: 30 } },
      Cam.opts.deviceId ? { deviceId: { exact: Cam.opts.deviceId } } : { facingMode: Cam.opts.facing || "user" }),
  });
  Cam.video.srcObject = Cam.stream; Cam.video.playsInline = true; Cam.video.muted = true;
  await Cam.video.play();
  await useModel(Cam.opts.model);
  resetFilters(); Cam.running = true; Cam._lastDetect = -1; Cam._slow = 0; Cam._fpsT = 0; Cam._fpsN = 0;
  loop();
  return Cam;
}
function resetFilters() { Cam.smooth2d.reset(); Cam.smooth3d.reset(); Cam.visState = []; }

async function stop() {
  Cam.running = false;
  if (Cam._raf) cancelAnimationFrame(Cam._raf);
  if (Cam._vfc && Cam.video && Cam.video.cancelVideoFrameCallback) Cam.video.cancelVideoFrameCallback(Cam._vfc);
  Cam._raf = Cam._vfc = 0;
  if (Cam.stream) Cam.stream.getTracks().forEach((t) => t.stop());
  Cam.stream = null; Cam.last = null; Cam._busy = false;
  if (Cam.video) Cam.video.srcObject = null;
  if (Cam.canvas) { const g = Cam.canvas.getContext("2d"); g.clearRect(0, 0, Cam.canvas.width, Cam.canvas.height); }
}

// The game comes first: count the page's animation frames, and if they fall below guardFps for 3 seconds in a
// row, make the camera lighter (heavy -> full -> lite model, then fewer readings a second).
function guard() {
  let n = 0, t0 = performance.now(), low = 0;
  const f = (now) => {
    if (!Cam.running) return;
    n++;
    if (now - t0 >= 1000) {
      const fps = (n * 1000) / (now - t0); Cam.pageFps = fps; n = 0; t0 = now;
      // not while a model is loading or just loaded (the first seconds are always slow)
      low = fps < Cam.opts.guardFps && !document.hidden && now > (Cam._graceUntil || 0) ? low + 1 : 0;
      if (low >= 3 && Cam.opts.autoStepDown && !Cam._stepping) {
        low = 0;
        if (STEP_DOWN[Cam.model]) { Cam._stepping = true; useModel(STEP_DOWN[Cam.model]).then(resetFilters).finally(() => (Cam._stepping = false)); }
        else if (Cam.maxHz > 8) Cam.maxHz = Math.max(8, Math.round(Cam.maxHz * 0.66));
      }
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

function loop() {
  guard();
  const v = Cam.video;
  const schedule = () => { if (v.requestVideoFrameCallback) Cam._vfc = v.requestVideoFrameCallback(tick); else Cam._raf = requestAnimationFrame(tick); };
  const tick = (now) => {
    if (!Cam.running) return;
    if (v.readyState >= 2 && v.currentTime !== Cam._lastDetect) {
      const t = typeof now === "number" ? now : performance.now();
      if (Cam.mode === "worker") {
        if (!Cam._busy && t - (Cam._lastSent || 0) >= 1000 / Cam.maxHz - 4) { // one frame in flight; at most maxHz a second
          Cam._lastSent = t;
          Cam._busy = true; Cam._lastDetect = v.currentTime;
          createImageBitmap(v).then((bitmap) => { if (!Cam.running || !Cam.worker) { bitmap.close(); Cam._busy = false; return; } Cam.worker.postMessage({ type: "frame", bitmap, t: t / 1000, ts: performance.now() }, [bitmap]); })
            .catch(() => { Cam._busy = false; });
        }
      } else if (t - (Cam._lastSent || 0) >= 1000 / Cam.maxHz - 4) { Cam._lastSent = t; Cam._lastDetect = v.currentTime; process(t); }
    }
    schedule();
  };
  schedule();
}

// Hysteresis on visibility: a point turns on above VIS_ON and off below VIS_OFF.
function steadyVis(pts) {
  return pts.map((p, i) => {
    const was = !!Cam.visState[i], v = p.visibility == null ? 1 : p.visibility;
    const on = was ? v >= VIS_OFF : v >= VIS_ON;
    Cam.visState[i] = on;
    return on ? Math.max(v, B.MIN_VIS) : Math.min(v, B.MIN_VIS - 0.01);
  });
}

function process(nowMs) {
  let res;
  const t0 = performance.now();
  try { res = Cam.landmarker.detectForVideo(Cam.video, t0); } catch (e) { console.warn("pose:", e); return; }
  Cam._took = performance.now() - t0;
  handle(res && res.landmarks && res.landmarks[0], res && res.worldLandmarks && res.worldLandmarks[0], nowMs / 1000);
}

// One detection result (from the worker or the main thread). t: seconds, when the frame was captured.
function handle(L, Wd, t) {
  if (!Cam.running) return;
  const v = Cam.video, took = Cam._took || 0;
  if (!Cam._fpsT) Cam._fpsT = t;
  Cam._fpsN++;
  if (t - Cam._fpsT >= 1) {
    Cam.fps = Cam._fpsN / (t - Cam._fpsT); Cam._fpsN = 0; Cam._fpsT = t;
    // Too slow for this computer: step down a model after 4 slow seconds in a row.
    Cam._slow = took > 80 && performance.now() > (Cam._graceUntil || 0) ? Cam._slow + 1 : 0; // the model itself is too slow here
    if (Cam._slow >= 4 && Cam.opts.autoStepDown && STEP_DOWN[Cam.model]) { Cam._slow = 0; useModel(STEP_DOWN[Cam.model]).then(resetFilters); }
  }

  let frame = null;
  if (L && Wd) {
    const vis = steadyVis(L);
    let lm = L.map((p, i) => ({ x: p.x, y: p.y, z: p.z, v: vis[i] }));
    let world = Wd.map((p, i) => ({ x: p.x, y: p.y, z: p.z, v: vis[i] }));
    if (Cam.opts.smooth) { lm = Cam.smooth2d.apply(lm, t); world = Cam.smooth3d.apply(world, t); }
    const W = v.videoWidth || 16, H = v.videoHeight || 9;
    const flat = lm.map((p) => ({ x: p.x * W / H, y: p.y, z: 0, v: p.v }));
    frame = { t, lm, world, angles: B.jointAngles(world), angles2d: B.jointAngles(flat), width: W, height: H };
  } else resetFilters();
  Cam.last = frame;
  for (const fn of Cam.listeners) { try { fn(frame, t); } catch (e) { console.error(e); } }
  draw(Cam.last);
}

const DEG = (d) => (d == null ? "" : Math.round(d) + "°");
function draw(frame) {
  const c = Cam.canvas, v = Cam.video;
  if (!c) return;
  if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth || 640; c.height = v.videoHeight || 360; }
  const g = c.getContext("2d"), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  if (!frame) return;
  const mir = Cam.opts.mirror, X = (p) => (mir ? 1 - p.x : p.x) * W, Y = (p) => p.y * H;
  const lm = frame.lm, show = (i) => lm[i] && lm[i].v >= B.MIN_VIS;
  const px = Math.max(2, W / 300);
  g.lineCap = "round"; g.lineJoin = "round";
  for (const [a, b] of B.BONES) {
    if (!show(a) || !show(b)) continue;
    const side = a >= 11 && b >= 11 && a % 2 === b % 2 ? (a % 2 ? "l" : "r") : "c";
    g.strokeStyle = side === "l" ? "#4cc9f0" : side === "r" ? "#ffb703" : "#e0e6ea"; // person's left blue, right amber
    g.lineWidth = px * 2.2;
    g.beginPath(); g.moveTo(X(lm[a]), Y(lm[a])); g.lineTo(X(lm[b]), Y(lm[b])); g.stroke();
  }
  for (const i of B.BODY_POINTS) {
    if (!show(i)) continue;
    g.fillStyle = "#fff"; g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = px * 0.7;
    g.beginPath(); g.arc(X(lm[i]), Y(lm[i]), px * 2.4, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  if (Cam.opts.labels) {
    g.font = `600 ${Math.max(12, Math.round(W / 50))}px system-ui, sans-serif`; g.textBaseline = "middle";
    for (const j of B.JOINTS) {
      const d = frame.angles[j.id];
      if (d == null) continue;
      const p = lm[j.pts[1]], x = X(p) + px * 6, y = Y(p);
      const s = DEG(j.hinge ? frame.angles[j.id + "_flex"] : d);
      g.lineWidth = px * 1.2; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(s, x, y);
      g.fillStyle = "#fff"; g.fillText(s, x, y);
    }
  }
  if (Cam.decorate) { try { Cam.decorate(g, frame, X, Y, px); } catch (e) { console.error(e); } }
}

Object.assign(Cam, { start, stop, MODELS, useModel });
RC.Camera = Cam;
})();
