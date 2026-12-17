// Pose detection off the main thread, so the game never waits for the camera (js/camera.js starts this).
// A classic worker: MediaPipe's loader needs importScripts, which module workers don't allow, so the CommonJS
// bundle is loaded by hand.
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
        runningMode: "VIDEO", numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.6,
      });
      const old = landmarker;
      let delegate = "GPU";
      try { landmarker = await V.PoseLandmarker.createFromOptions(files, opts("GPU")); } catch (_) { delegate = "CPU"; landmarker = await V.PoseLandmarker.createFromOptions(files, opts("CPU")); }
      if (old) { try { old.close(); } catch (_) {} }
      self.postMessage({ type: "ready", delegate, model: m.name });
    } catch (err) { self.postMessage({ type: "error", message: String((err && err.message) || err) }); }
  } else if (m.type === "frame") {
    let res = null;
    const t0 = performance.now();
    try { if (landmarker) res = landmarker.detectForVideo(m.bitmap, m.ts); } catch (_) {}
    try { m.bitmap.close(); } catch (_) {}
    self.postMessage({
      type: "result", t: m.t, took: performance.now() - t0,
      landmarks: res && res.landmarks && res.landmarks[0] ? res.landmarks[0] : null,
      world: res && res.worldLandmarks && res.worldLandmarks[0] ? res.worldLandmarks[0] : null,
    });
  }
};
