// Camera pose tracking in the browser (RC.Camera). MediaPipe Pose Landmarker runs on-device through WebAssembly:
// no video leaves the computer, and only landmarks and joint angles are kept. Needs js/bodypose.js first.
//
//   await RC.Camera.start({ video, canvas, model: "heavy", mirror: true });
//   RC.Camera.onFrame((f, t) => ...);   // f = { t, lm, world, angles, angles2d } or null when nobody is in view
//   RC.Camera.stop();
//
// Hands: start({ hands: true }) also runs MediaPipe Hand Landmarker in js/hand-worker.js (21 points a hand), for
// the grasp, pinch and wrist exercises. start({ pose: false }) skips the body model (hand-only exercises).
//   RC.Camera.hand      newest hand reading { t, hands: [{ lm, world, label, score }] } (smoothed), or null
//   RC.Camera.onHand(fn)  called with every hand reading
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
  showVideo: true, _frames: new Map(), rtm: null, rtmMs: 0, _rtmWorker: null, _rawL: null, _pair: null,
  onFrame(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; },
  hand: null, handFps: 0, handListeners: [], _handWorker: null, _handSlots: [],
  onHand(fn) { this.handListeners.push(fn); return () => { this.handListeners = this.handListeners.filter((f) => f !== fn); }; },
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
        if (m.type === "result") { Cam._took = m.took; if (m.landmarks) Cam._rawL = m.landmarks; arrive(m.t, "mp", m); }
        else if (m.type === "ready" || m.type === "error") { const r = Cam._pending; Cam._pending = null; if (r) (m.type === "ready" ? r.resolve(m) : r.reject(new Error(m.message))); }
      };
      Cam.worker.onerror = (e) => { const r = Cam._pending; Cam._pending = null; if (r) r.reject(new Error(e.message || "worker failed")); };
    }
    Cam._pending = { resolve, reject };
    Cam.worker.postMessage({ type: "init", name: model, model: abs(MODELS[model] || MODELS.full), wasm: abs("vendor/mediapipe/wasm"), bundle: abs("vendor/mediapipe/vision_bundle.cjs") });
  });
}
// RTMPose, the more precise joint finder, in its own worker beside MediaPipe (js/rtm-worker.js). WebGPU only.
const RTM_MODEL = "vendor/rtmpose/rtmpose-m-body7-256x192.onnx";
function initRtm() {
  if (Cam._rtmInit) return Cam._rtmInit;
  if (Cam.opts.rtm === false || typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || !navigator.gpu) return (Cam._rtmInit = Promise.resolve(false));
  return (Cam._rtmInit = new Promise((resolve) => {
    const w = new Worker(abs("js/rtm-worker.js"));
    const fail = () => { w.terminate(); Cam._rtmWorker = null; Cam.rtm = null; resolve(false); };
    w.onerror = fail;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { if (!m.ok) return fail(); Cam._rtmWorker = w; Cam.rtm = m.ep; resolve(true); }
      else if (m.type === "result") { Cam.rtmMs = m.took; arrive(m.t, "rtm", m); }
    };
    w.postMessage({ type: "init", ort: abs("vendor/ort/ort.min.js"), ortBase: abs("vendor/ort/"), model: abs(Cam.opts.rtmModel || RTM_MODEL), eps: Cam.opts.rtmEPs });
  }));
}
// The hand model in its own worker (js/hand-worker.js). Kept loaded between exercises once started.
const HAND_MODEL = "vendor/mediapipe/hand_landmarker.task";
function initHands() {
  if (Cam._handInit) return Cam._handInit;
  if (typeof Worker === "undefined" || typeof createImageBitmap !== "function") return Promise.reject(new Error("Hand tracking needs a newer browser."));
  return (Cam._handInit = new Promise((resolve, reject) => {
    const w = new Worker(abs("js/hand-worker.js"));
    w.onerror = (e) => { Cam._handInit = null; w.terminate(); reject(new Error(e.message || "hand tracker failed to load")); };
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { Cam._handWorker = w; Cam.handDelegate = m.delegate; resolve(true); }
      else if (m.type === "error") { Cam._handInit = null; w.terminate(); reject(new Error(m.message)); }
      else if (m.type === "result") { Cam._handBusy = false; Cam.handMs = m.took; handleHands(m.hands, m.t); }
    };
    w.postMessage({ type: "init", model: abs(HAND_MODEL), wasm: abs("vendor/mediapipe/wasm"), bundle: abs("vendor/mediapipe/vision_bundle.cjs") });
  }));
}
// Each hand keeps its own smoothing filters: a new reading goes to the slot whose wrist was nearest last time.
function handleHands(raw, t) {
  if (!Cam.running) return;
  if (!Cam._hfT || t < Cam._hfT) Cam._hfT = t;
  Cam._hfN = (Cam._hfN || 0) + 1;
  if (t - Cam._hfT >= 1) { Cam.handFps = Cam._hfN / (t - Cam._hfT); Cam._hfN = 0; Cam._hfT = t; }
  const slots = Cam._handSlots, used = new Set(), hands = [];
  for (const h of raw || []) {
    if (!h.lm || !h.world) continue;
    let best = -1, bd = 0.15; // further than this across the picture: a different hand
    slots.forEach((s, i) => { if (used.has(i) || !s.last) return; const d = Math.hypot(s.last.x - h.lm[0].x, s.last.y - h.lm[0].y); if (d < bd) { bd = d; best = i; } });
    if (best < 0) { best = slots.findIndex((s, i) => !used.has(i) && t - s.t > 0.5); if (best < 0) { best = slots.length; slots.push({}); } slots[best] = { s2: new B.PoseSmoother(1.2, 8), s3: new B.PoseSmoother(1.2, 6) }; }
    used.add(best);
    const s = slots[best], lm = h.lm.map((p) => ({ x: p.x, y: p.y, z: p.z, v: 1 })), world = h.world.map((p) => ({ x: p.x, y: p.y, z: p.z, v: 1 }));
    s.last = lm[0]; s.t = t;
    hands.push({ lm: Cam.opts.smooth ? s.s2.apply(lm, t) : lm, world: Cam.opts.smooth ? s.s3.apply(world, t) : world, label: h.label, score: h.score });
  }
  Cam.hand = { t, hands };
  for (const fn of Cam.handListeners) { try { fn(Cam.hand, t); } catch (e) { console.error(e); } }
  if (Cam.opts.pose === false) { Cam._shown = Cam._frames.get(t) || Cam._shown; draw(null); }
}

// Both models get the same frame; it is handled once both answers are in.
function arrive(t, who, m) {
  const P = Cam._pair;
  if (!P || P.t !== t) return;
  P[who] = m;
  if (!P.mp || (P.wantRtm && !P.rtm)) return;
  Cam._pair = null; Cam._busy = false;
  handle(P.mp.landmarks, P.mp.world, t, P.rtm && P.rtm.kp);
}
// Box around the person from MediaPipe's last landmarks (normalized), padded like RTMPose's training data and
// shaped 3:4 like its input.
const BOX_POINTS = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
function personBox(L, W, H) {
  if (!L) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
  for (const i of BOX_POINTS) {
    const p = L[i];
    if (!p || (p.visibility != null && p.visibility < 0.3)) continue;
    x0 = Math.min(x0, p.x * W); x1 = Math.max(x1, p.x * W); y0 = Math.min(y0, p.y * H); y1 = Math.max(y1, p.y * H); n++;
  }
  if (n < 4) return null;
  let w = (x1 - x0) * 1.25, h = (y1 - y0) * 1.25;
  if (w / h > 192 / 256) h = (w * 256) / 192; else w = (h * 192) / 256;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w, h };
}
// MediaPipe landmark index of each of RTMPose's 17 COCO joints.
const MP_OF_COCO = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
// RTMPose's picture positions replace MediaPipe's where it is confident; visibility uses both models.
function mergeRtm(L, kp) {
  if (!L || !kp) return L;
  L = L.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility }));
  for (let k = 0; k < kp.length; k++) {
    const [x, y, sc] = kp[k], p = L[MP_OF_COCO[k]];
    if (sc > 0.3) { p.x = x; p.y = y; p.visibility = Math.max(p.visibility == null ? 0 : p.visibility, Math.min(1, sc)); }
    else if (p.visibility != null) p.visibility *= 0.6;
  }
  return L;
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
  Cam.opts = Object.assign({ model: "heavy", mirror: true, width: 1280, height: 720, smooth: true, labels: true, deviceId: null, autoStepDown: true, maxHz: 20, guardFps: 40 }, opts);
  Cam.maxHz = Cam.opts.maxHz;
  Cam.video = opts.video; Cam.canvas = opts.canvas;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("This browser has no camera access (needs https).");
  Cam.stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: Object.assign({ width: { ideal: Cam.opts.width }, height: { ideal: Cam.opts.height }, frameRate: { ideal: 30 } },
      Cam.opts.deviceId ? { deviceId: { exact: Cam.opts.deviceId } } : { facingMode: Cam.opts.facing || "user" }),
  });
  // Some laptop cameras zoom onto the face by themselves (Windows Studio Effects automatic framing, Center Stage),
  // which crops the limbs out. Ask the browser to turn that off where it can (js/camframe.js).
  Cam.framing = RC.CamFrame ? await RC.CamFrame.turnOff(Cam.stream.getVideoTracks()[0]) : "unknown";
  Cam.video.srcObject = Cam.stream; Cam.video.playsInline = true; Cam.video.muted = true;
  await Cam.video.play();
  Cam.hand = null; Cam._handSlots = []; Cam._handBusy = false;
  const body = Cam.opts.pose !== false;
  await Promise.all([body ? useModel(Cam.opts.model) : null, body && Cam.opts.rtm !== false ? initRtm() : null, Cam.opts.hands ? initHands() : null]);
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
  Cam.stream = null; Cam.last = null; Cam._busy = false; Cam._pair = null; Cam._rawL = null; Cam.hand = null; Cam._handBusy = false; Cam._handSlots = [];
  for (const b of Cam._frames.values()) b.close(); Cam._frames.clear(); Cam._shown = null;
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
    const t = typeof now === "number" ? now : performance.now();
    if (Cam.opts.hands && Cam._handWorker && v.readyState >= 2 && v.currentTime !== Cam._lastHand) sendHand(v, t);
    if (Cam.opts.pose !== false && v.readyState >= 2 && v.currentTime !== Cam._lastDetect) {
      if (Cam.mode === "worker") {
        if (Cam._busy && t - (Cam._lastSent || 0) > 2000) { Cam._busy = false; Cam._pair = null; } // a lost answer never stalls the camera
        if (!Cam._busy && t - (Cam._lastSent || 0) >= 1000 / Cam.maxHz - 4) { // one frame in flight; at most maxHz a second
          Cam._lastSent = t;
          Cam._busy = true; Cam._lastDetect = v.currentTime;
          const box = Cam._rtmWorker && Cam.opts.rtm !== false ? personBox(Cam._rawL, v.videoWidth, v.videoHeight) : null, ts = t / 1000;
          // one copy for each model, and one to draw the skeleton on (so the picture and the lines match)
          Promise.all([createImageBitmap(v), box ? createImageBitmap(v) : null, Cam.showVideo ? createImageBitmap(v) : null]).then(([a, b, keep]) => {
            if (!Cam.running || !Cam.worker) { [a, b, keep].forEach((x) => x && x.close()); Cam._busy = false; return; }
            if (keep) { Cam._frames.set(ts, keep); while (Cam._frames.size > 4) { const k = Cam._frames.keys().next().value; Cam._frames.get(k).close(); Cam._frames.delete(k); } }
            Cam._pair = { t: ts, wantRtm: !!b, mp: null, rtm: null };
            Cam.worker.postMessage({ type: "frame", bitmap: a, t: ts, ts: performance.now() }, [a]);
            if (b) Cam._rtmWorker.postMessage({ type: "frame", bitmap: b, t: ts, box }, [b]);
          }).catch(() => { Cam._busy = false; });
        }
      } else if (t - (Cam._lastSent || 0) >= 1000 / Cam.maxHz - 4) { Cam._lastSent = t; Cam._lastDetect = v.currentTime; process(t); }
    }
    schedule();
  };
  schedule();
}

// One frame at a time to the hand worker, at most maxHz a second. Without the body model the hand reading also
// keeps the frame it measured, so the picture and the drawn hand match.
function sendHand(v, t) {
  if (Cam._handBusy && t - (Cam._handSent || 0) > 2000) Cam._handBusy = false; // a lost answer never stalls it
  if (Cam._handBusy || t - (Cam._handSent || 0) < 1000 / Cam.maxHz - 4) return;
  Cam._handBusy = true; Cam._handSent = t; Cam._lastHand = v.currentTime;
  const ts = t / 1000, keep = Cam.opts.pose === false && Cam.showVideo;
  Promise.all([createImageBitmap(v), keep ? createImageBitmap(v) : null]).then(([a, k]) => {
    if (!Cam.running || !Cam._handWorker) { a.close(); if (k) k.close(); Cam._handBusy = false; return; }
    if (k) { Cam._frames.set(ts, k); while (Cam._frames.size > 4) { const q = Cam._frames.keys().next().value; Cam._frames.get(q).close(); Cam._frames.delete(q); } }
    Cam._handWorker.postMessage({ type: "frame", bitmap: a, t: ts, ts: performance.now() }, [a]);
  }).catch(() => { Cam._handBusy = false; });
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
function handle(L, Wd, t, kp) {
  if (!Cam.running) return;
  Cam._shown = Cam._frames.get(t) || null;
  L = mergeRtm(L, kp);
  const v = Cam.video, took = Cam._took || 0;
  if (!Cam._fpsT || t < Cam._fpsT) Cam._fpsT = t;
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
  // Draw the very frame that was measured under its skeleton: the live video runs ahead of the measurement,
  // which made the lines look misplaced on a moving arm.
  const img = Cam.mode === "worker" ? Cam._shown : null;
  if (Cam.showVideo && img) { g.save(); if (Cam.opts.mirror) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(img, 0, 0, W, H); g.restore(); }
  const mir = Cam.opts.mirror, X = (p) => (mir ? 1 - p.x : p.x) * W, Y = (p) => p.y * H;
  const pxH = Math.max(2, W / 300);
  if (Cam.opts.hands) drawHands(g, X, Y, pxH);
  if (!frame) { if (Cam.decorateHand) { try { Cam.decorateHand(g, X, Y, pxH); } catch (e) { console.error(e); } } return; }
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
  if (Cam.decorateHand) { try { Cam.decorateHand(g, X, Y, px); } catch (e) { console.error(e); } }
}
// The hand's 21 points and bones (thumb amber, fingers blue), from the newest reading if it is fresh.
const HAND_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
function drawHands(g, X, Y, px) {
  const h = Cam.hand; if (!h || performance.now() / 1000 - h.t > 0.5) return;
  g.lineCap = "round";
  for (const hand of h.hands) {
    const L = hand.lm;
    for (const [a, b] of HAND_BONES) {
      g.strokeStyle = b <= 4 ? "#ffb703" : "#4cc9f0"; g.lineWidth = px * 1.6;
      g.beginPath(); g.moveTo(X(L[a]), Y(L[a])); g.lineTo(X(L[b]), Y(L[b])); g.stroke();
    }
    for (const p of L) { g.fillStyle = "#fff"; g.beginPath(); g.arc(X(p), Y(p), px * 1.5, 0, Math.PI * 2); g.fill(); }
  }
}

Object.assign(Cam, { start, stop, MODELS, useModel, HAND_BONES, _personBox: personBox, _mergeRtm: mergeRtm });
RC.Camera = Cam;
})();
