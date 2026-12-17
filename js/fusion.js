// Two-camera fusion for body pose. Pure math (no DOM), shared by the camera lab and the Node tests.
//
// Each camera gives 33 "world" landmarks in its own axes (metres, origin at the hips). A single camera is
// good at left/right and up/down but poor at depth (toward/away from the lens), typically 2-4x worse. Two
// cameras at an angle each cover the other's weak axis. To combine them we need:
//   1. the rotation between the two cameras' frames, found from the person's own skeleton (Horn's method)
//      and averaged over many frames, since the cameras don't move during a session;
//   2. a per-axis weighted average: each camera's reading is trusted less along its own depth axis.
// Cameras that are ~90 degrees apart help most; two cameras side by side add little over one.
(function (root) {
"use strict";

// ---------------------------------------------------------------- small linear algebra
const qnorm = (q) => { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; };
function qToMat(q) { // q = [w,x,y,z] -> row-major 3x3
  const [w, x, y, z] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const madd = (A, B) => A.map((x, i) => x + B[i]);
function inv3(M) {
  const [a, b, c, d, e, f, g, h, i] = M;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const s = 1 / det;
  return [A * s, -(b * i - c * h) * s, (b * f - c * e) * s, B * s, (a * i - c * g) * s, -(a * f - c * d) * s, C * s, -(a * h - b * g) * s, (a * e - b * d) * s];
}
// Symmetric 4x4 eigenvector for the largest eigenvalue, by Jacobi rotations.
function topEigen4(N) {
  const A = N.map((r) => r.slice()), V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) off += A[i][j] * A[i][j];
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  let best = 0; for (let i = 1; i < 4; i++) if (A[i][i] > A[best][best]) best = i;
  return [V[0][best], V[1][best], V[2][best], V[3][best]];
}

// ---------------------------------------------------------------- rotation between the two cameras
const MIN_VIS = 0.5;
// Best rotation q (as [w,x,y,z]) taking camera B's frame to camera A's frame, from landmarks both see.
// a, b: 33 landmarks [{x,y,z,v}]. Returns { q, rmsd, n } or null if too few shared points.
function horn(a, b, minVis = MIN_VIS) {
  const idx = [];
  for (let i = 0; i < a.length; i++) if (a[i] && b[i] && (a[i].v == null || a[i].v >= minVis) && (b[i].v == null || b[i].v >= minVis)) idx.push(i);
  if (idx.length < 8) return null;
  const ca = [0, 0, 0], cb = [0, 0, 0];
  for (const i of idx) { ca[0] += a[i].x; ca[1] += a[i].y; ca[2] += a[i].z; cb[0] += b[i].x; cb[1] += b[i].y; cb[2] += b[i].z; }
  for (let k = 0; k < 3; k++) { ca[k] /= idx.length; cb[k] /= idx.length; }
  let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0;
  for (const i of idx) {
    const px = b[i].x - cb[0], py = b[i].y - cb[1], pz = b[i].z - cb[2], qx = a[i].x - ca[0], qy = a[i].y - ca[1], qz = a[i].z - ca[2];
    Sxx += px * qx; Sxy += px * qy; Sxz += px * qz; Syx += py * qx; Syy += py * qy; Syz += py * qz; Szx += pz * qx; Szy += pz * qy; Szz += pz * qz;
  }
  const q = qnorm(topEigen4([
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ]));
  const M = qToMat(q);
  let e = 0;
  for (const i of idx) {
    const r = mv(M, [b[i].x - cb[0], b[i].y - cb[1], b[i].z - cb[2]]);
    e += (r[0] - (a[i].x - ca[0])) ** 2 + (r[1] - (a[i].y - ca[1])) ** 2 + (r[2] - (a[i].z - ca[2])) ** 2;
  }
  return { q, rmsd: Math.sqrt(e / idx.length), n: idx.length };
}

// Collects per-frame rotation estimates and averages them. The cameras are fixed, so many frames beat one.
// Once `need` good samples are in, the average is "locked" and used for every later frame.
class Calibration {
  constructor(opts = {}) { this.need = opts.need || 60; this.maxRmsd = opts.maxRmsd || 0.12; this.qs = []; this.q = null; this.locked = false; this.spread = null; }
  reset() { this.qs = []; this.q = null; this.locked = false; this.spread = null; }
  add(a, b) {
    if (this.locked) return;
    const h = horn(a, b);
    if (!h || h.rmsd > this.maxRmsd) return;
    this.qs.push(h.q);
    if (this.qs.length >= 5) this._average();
    if (this.qs.length >= this.need) this.locked = true;
  }
  _average() {
    const ref = this.qs[0], acc = [0, 0, 0, 0];
    for (const q of this.qs) { const s = q[0] * ref[0] + q[1] * ref[1] + q[2] * ref[2] + q[3] * ref[3] < 0 ? -1 : 1; for (let i = 0; i < 4; i++) acc[i] += s * q[i]; }
    this.q = qnorm(acc);
    // Spread: RMS angle (degrees) between each sample and the mean. Large = the person hasn't moved enough
    // or a view is unreliable.
    let s2 = 0; for (const q of this.qs) { const d = Math.abs(q[0] * this.q[0] + q[1] * this.q[1] + q[2] * this.q[2] + q[3] * this.q[3]); const ang = 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; s2 += ang * ang; }
    this.spread = Math.sqrt(s2 / this.qs.length);
  }
  get progress() { return Math.min(1, this.qs.length / this.need); }
}

// ---------------------------------------------------------------- the fusion itself
// sxy: expected error (m) across the image, sz: along the lens axis. Depth is the weak axis.
function fuse(a, b, q, opts = {}) {
  const sxy = opts.sxy || 0.02, sz = opts.sz || 0.06;
  const R = qToMat(q), ix = 1 / (sxy * sxy), iz = 1 / (sz * sz);
  // Information matrix for a view whose lens axis (in the common frame) is d: ix*(I - d dT) + iz*(d dT).
  const info = (d, v) => {
    const w = v * v;
    return [w * (ix + (iz - ix) * d[0] * d[0]), w * (iz - ix) * d[0] * d[1], w * (iz - ix) * d[0] * d[2],
      w * (iz - ix) * d[1] * d[0], w * (ix + (iz - ix) * d[1] * d[1]), w * (iz - ix) * d[1] * d[2],
      w * (iz - ix) * d[2] * d[0], w * (iz - ix) * d[2] * d[1], w * (ix + (iz - ix) * d[2] * d[2])];
  };
  const dA = [0, 0, 1], dB = mv(R, [0, 0, 1]);
  const out = [];
  for (let i = 0; i < a.length; i++) {
    const pa = a[i], pb = b[i];
    const va = pa ? (pa.v == null ? 1 : pa.v) : 0, vb = pb ? (pb.v == null ? 1 : pb.v) : 0;
    const okA = va >= MIN_VIS, okB = vb >= MIN_VIS;
    if (okA && okB) {
      const Ia = info(dA, va), Ib = info(dB, vb), pbR = mv(R, [pb.x, pb.y, pb.z]);
      const S = inv3(madd(Ia, Ib));
      const rhs = madd(mv(Ia, [pa.x, pa.y, pa.z]), mv(Ib, pbR));
      const p = S ? mv(S, rhs) : [pa.x, pa.y, pa.z];
      out.push({ x: p[0], y: p[1], z: p[2], v: 1 - (1 - va) * (1 - vb), src: 2 });
    } else if (okA) out.push({ x: pa.x, y: pa.y, z: pa.z, v: va, src: 0 });
    else if (okB) { const p = mv(R, [pb.x, pb.y, pb.z]); out.push({ x: p[0], y: p[1], z: p[2], v: vb, src: 1 }); }
    else out.push({ x: pa ? pa.x : 0, y: pa ? pa.y : 0, z: pa ? pa.z : 0, v: Math.max(va, vb), src: -1 });
  }
  return out;
}

// ---------------------------------------------------------------- time pairing
// Phone clock -> computer clock: the smallest (arrival - sent) lately has the least network delay in it.
class ClockSync {
  constructor() { this.d = []; this.offset = null; }
  update(recv, sentMs) { this.d.push(recv - sentMs / 1000); if (this.d.length > 300) this.d.shift(); this.offset = Math.min(...this.d); return sentMs / 1000 + this.offset; }
}

// Keeps recent landmark frames from the second camera and returns them interpolated to a given instant.
class FrameBuffer {
  constructor(maxAge = 3) { this.f = []; this.maxAge = maxAge; }
  push(t, w, n) { this.f.push({ t, w, n }); while (this.f.length && t - this.f[0].t > this.maxAge) this.f.shift(); }
  get last() { return this.f[this.f.length - 1] || null; }
  clear() { this.f = []; }
  // Landmarks at time t, linearly interpolated between the two frames around it; null if the nearest
  // frame is farther than maxGap seconds away (so a stalled phone camera never produces stale data).
  at(t, maxGap = 0.12) {
    const f = this.f; if (!f.length) return null;
    let hi = f.findIndex((x) => x.t >= t);
    if (hi === -1) return t - f[f.length - 1].t <= maxGap ? f[f.length - 1].w : null;
    if (hi === 0) return f[0].t - t <= maxGap ? f[0].w : null;
    const A = f[hi - 1], B = f[hi];
    if (B.t - A.t > maxGap * 2) return Math.abs(t - A.t) < Math.abs(B.t - t) ? (t - A.t <= maxGap ? A.w : null) : (B.t - t <= maxGap ? B.w : null);
    const k = (t - A.t) / (B.t - A.t);
    return A.w.map((p, i) => ({ x: p.x + (B.w[i].x - p.x) * k, y: p.y + (B.w[i].y - p.y) * k, z: p.z + (B.w[i].z - p.z) * k, v: Math.min(p.v == null ? 1 : p.v, B.w[i].v == null ? 1 : B.w[i].v) }));
  }
}

const api = { horn, Calibration, fuse, ClockSync, FrameBuffer, qToMat, mv };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else (root.RC = root.RC || {}).Fusion = api;
})(typeof self !== "undefined" ? self : this);
