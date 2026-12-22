// Hand detection off the main thread (js/camera.js starts this when an exercise needs the hand: the grasp and
// pinch exercises, and the wrist exercises, which need the knuckles the body model can't see well).
// MediaPipe Hand Landmarker: 21 points per hand, in the picture and in metres. A classic worker, like
// js/pose-worker.js, because MediaPipe's loader needs importScripts-style loading.
"use strict";
let landmarker = null, vision = null;

async function loadVision(url) {
  if (vision) return vision;
  const code = await (await fetch(url)).text();
  const module = { exports: {} };
  new Function("module", "exports", code)(module, module.exports);
  return (vision = module.exports);
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "init") {
    try {
      const V = await loadVision(m.bundle);
      const files = await V.FilesetResolver.forVisionTasks(m.wasm);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: m.model, delegate },
        canvas: delegate === "GPU" && typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1) : undefined,
        runningMode: "VIDEO", numHands: 2,
        minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      let delegate = "GPU";
      try { landmarker = await V.HandLandmarker.createFromOptions(files, opts("GPU")); } catch (_) { delegate = "CPU"; landmarker = await V.HandLandmarker.createFromOptions(files, opts("CPU")); }
      self.postMessage({ type: "ready", delegate });
    } catch (err) { self.postMessage({ type: "error", message: String((err && err.message) || err) }); }
  } else if (m.type === "frame") {
    let res = null;
    const t0 = performance.now();
    try { if (landmarker) res = landmarker.detectForVideo(m.bitmap, m.ts); } catch (_) {}
    try { m.bitmap.close(); } catch (_) {}
    const hands = [];
    if (res && res.landmarks) {
      res.landmarks.forEach((lm, i) => {
        const h = res.handedness && res.handedness[i] && res.handedness[i][0];
        hands.push({ lm, world: res.worldLandmarks ? res.worldLandmarks[i] : null, score: h ? h.score : 0, label: h ? h.categoryName : "" });
      });
    }
    self.postMessage({ type: "result", t: m.t, took: performance.now() - t0, hands });
  }
};
