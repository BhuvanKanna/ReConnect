// RTMPose-m (OpenMMLab, Apache-2.0) in its own worker, run with ONNX Runtime Web on WebGPU. js/camera.js sends
// each frame here and to MediaPipe (js/pose-worker.js) at the same time, so the two run side by side.
//
// Why two models: MediaPipe finds the person, says which joints are visible, and estimates depth (3D).
// RTMPose places the 17 main body joints in the picture more precisely. On 160 hand-labelled COCO photos it put
// joints 40% closer to the true position than MediaPipe heavy (3.0% vs 4.9% of body size) and cut joint-angle
// error from 11.0 to 8.0 degrees (docs/camera-lab.md). The model file keeps its weights as float16 to halve the
// download; it computes in float32, so its results are the same.
//
// Only WebGPU: without it (no cross-origin isolation on GitHub Pages, so single-threaded wasm) it takes ~300 ms
// a frame, and MediaPipe alone is the better choice. Then init replies { ok: false }.
"use strict";
let session = null, ep = null;
const IW = 192, IH = 256, MEAN = [123.675, 116.28, 103.53], STD = [58.395, 57.12, 57.375];
let canvas = null, ctx = null;

async function init(m) {
  importScripts(m.ort);
  const ort = self.ort;
  ort.env.wasm.wasmPaths = m.ortBase;
  ort.env.wasm.numThreads = 1;
  for (const e of m.eps || ["webgpu"]) {
    try { session = await ort.InferenceSession.create(m.model, { executionProviders: [e], graphOptimizationLevel: "all" }); ep = e; break; }
    catch (_) { session = null; }
  }
  if (session) await run(null, null); // the first run compiles the GPU programs; do it before frames arrive
  return !!session;
}

// box: {cx, cy, w, h} in pixels of the bitmap, already in the model's 3:4 shape.
async function run(bitmap, box) {
  if (!canvas) { canvas = new OffscreenCanvas(IW, IH); ctx = canvas.getContext("2d", { willReadFrequently: true }); }
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, IW, IH);
  if (bitmap) ctx.drawImage(bitmap, box.cx - box.w / 2, box.cy - box.h / 2, box.w, box.h, 0, 0, IW, IH);
  const px = ctx.getImageData(0, 0, IW, IH).data, N = IW * IH, f = new Float32Array(3 * N);
  // Channels in B, G, R order (how the model was trained, and what scored best in our benchmark), normalized.
  for (let i = 0; i < N; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    f[i] = (b - MEAN[0]) / STD[0]; f[N + i] = (g - MEAN[1]) / STD[1]; f[2 * N + i] = (r - MEAN[2]) / STD[2];
  }
  const out = await session.run({ input: new self.ort.Tensor("float32", f, [1, 3, IH, IW]) });
  if (!bitmap) return null;
  // SimCC: one score per half-pixel column and row for each joint; the best of each is the joint's position.
  const sx = out.simcc_x.data, sy = out.simcc_y.data, LX = sx.length / 17, LY = sy.length / 17, kp = [];
  for (let k = 0; k < 17; k++) {
    let bx = 0, vx = -Infinity, by = 0, vy = -Infinity;
    for (let i = 0; i < LX; i++) { const v = sx[k * LX + i]; if (v > vx) { vx = v; bx = i; } }
    for (let i = 0; i < LY; i++) { const v = sy[k * LY + i]; if (v > vy) { vy = v; by = i; } }
    const x = box.cx - box.w / 2 + (bx / 2) * (box.w / IW), y = box.cy - box.h / 2 + (by / 2) * (box.h / IH);
    kp.push([x / bitmap.width, y / bitmap.height, (vx + vy) / 2]);
  }
  return kp;
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "init") {
    let ok = false;
    try { ok = await init(m); } catch (err) { ok = false; }
    self.postMessage({ type: "ready", ok, ep });
  } else if (m.type === "frame") {
    let kp = null;
    const t0 = performance.now();
    try { kp = await run(m.bitmap, m.box); } catch (_) { kp = null; }
    try { m.bitmap.close(); } catch (_) {}
    self.postMessage({ type: "result", t: m.t, kp, took: performance.now() - t0 });
  }
};
