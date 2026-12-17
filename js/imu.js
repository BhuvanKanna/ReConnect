// Camera + phone sensor fusion for one limb (RC.LimbFusion). Pure math, no DOM; Node tests load it too.
//
// The phone, held in one hand, measures its own orientation very precisely (the OS fuses gyroscope,
// accelerometer and compass), but it doesn't know which arm it is on, how it sits in the hand, or where the
// body is. The camera knows the body and both arms but its angles are noisy (several degrees) and a little
// late. So:
//
//   1. Which hand holds the phone: the phone's gyroscope speed is matched against how fast each forearm turns
//      on camera. The arm that moves with the phone is the one holding it. Its wrist/hand landmarks are the
//      phone's position in the picture.
//   2. Clock sync: the same two speed signals are cross-correlated to measure the delay between the phone's
//      stream and the camera's, which is then removed. Speeds are used because they don't depend on how the
//      phone is held.
//   3. Calibration: the phone axis that best follows the forearm (in angle from straight down) is chosen from
//      the six candidates (+/- x, y, z), and the fixed offset between phone and forearm (grip) is measured.
//   4. Fusion: forearm angle = phone angle + offset. The offset keeps adapting slowly toward the camera while
//      the arm is still, so the phone gives the precision and the camera stops any slow drift. Elbow angle =
//      camera upper arm with the phone-corrected forearm. Forearm rotation (palm up/down) comes from the phone
//      only, since a camera can barely see it.
(function (root) {
"use strict";
const D = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const acosd = (x) => Math.acos(clamp(x, -1, 1)) * D;
const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// Earth's "up" in the phone's own axes, from a [w,x,y,z] quaternion (same math as js/orient.js).
function upOf(q) { const [w, x, y, z] = q; return [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]; }

const AXES = [
  { id: "+x", e: [1, 0, 0] }, { id: "-x", e: [-1, 0, 0] }, { id: "+y", e: [0, 1, 0] },
  { id: "-y", e: [0, -1, 0] }, { id: "+z", e: [0, 0, 1] }, { id: "-z", e: [0, 0, -1] },
];
// Angle (deg) between a phone axis and straight down. 0 = pointing at the floor, 180 = at the ceiling.
const axisFromDown = (u, e) => acosd(-(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]));
// Rotation of the phone about an axis, measured against gravity (palm up/down when the axis runs along the
// forearm). Meaningless when that axis points straight up or down.
function rollAbout(u, axisId) {
  const a = axisId[1], s = axisId[0] === "-" ? -1 : 1;
  if (a === "x") return Math.atan2(u[1], u[2]) * D * s;
  if (a === "y") return Math.atan2(u[0], u[2]) * D * s;
  return Math.atan2(u[0], u[1]) * D * s;
}

// Camera side: forearm and upper-arm directions from 3D landmarks (MediaPipe world, y down).
const SIDES = { l: { s: 11, e: 13, w: 15, hand: [15, 17, 19, 21] }, r: { s: 12, e: 14, w: 16, hand: [16, 18, 20, 22] } };
const MIN_VIS = 0.6;
function unit(a, b) { const v = [b.x - a.x, b.y - a.y, b.z - a.z], n = Math.hypot(v[0], v[1], v[2]); return n ? v.map((x) => x / n) : null; }
function armOf(world, side) {
  const S = SIDES[side], sh = world[S.s], el = world[S.e], wr = world[S.w];
  const vis = Math.min(sh.v == null ? 1 : sh.v, el.v == null ? 1 : el.v, wr.v == null ? 1 : wr.v);
  const fore = unit(el, wr), upper = unit(sh, el);
  if (!fore || !upper) return null;
  return { fore, upper, vis, incl: acosd(fore[1]) }; // y is down, so fore[1] = cos(angle from down)
}
// The forearm direction with its tilt replaced by `inclDeg`, keeping the camera's compass direction.
function withIncl(d, inclDeg) {
  const h = Math.hypot(d[0], d[2]), r = inclDeg / D, s = Math.sin(r);
  if (h < 1e-6) return [s, Math.cos(r), 0];
  return [s * d[0] / h, Math.cos(r), s * d[2] / h];
}
const angleBetween = (a, b) => acosd(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);

// ---- small series helpers
function interp(ts, vs, t) {
  const n = ts.length; if (!n || t < ts[0] || t > ts[n - 1]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  if (ts[hi] === ts[lo]) return vs[lo];
  if (ts[hi] - ts[lo] > 0.25) return null;
  return vs[lo] + (vs[hi] - vs[lo]) * (t - ts[lo]) / (ts[hi] - ts[lo]);
}
function pearson(a, b) {
  let n = 0, sa = 0, sb = 0;
  for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) { n++; sa += a[i]; sb += b[i]; }
  if (n < 20) return null;
  const ma = sa / n, mb = sb / n;
  let c = 0, va = 0, vb = 0;
  for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) { const x = a[i] - ma, y = b[i] - mb; c += x * y; va += x * x; vb += y * y; }
  if (va < 1e-9 || vb < 1e-9) return null;
  return c / Math.sqrt(va * vb);
}

class LimbFusion {
  constructor(opts = {}) {
    this.win = opts.window || 6; // seconds of history used for association, sync and calibration
    this.tau = opts.tau || 10; // seconds: how slowly the offset follows the camera
    this.reset();
  }
  reset() {
    this.ph = []; // { t, u, w (deg/s) }
    this.cam = []; // { t, l: arm|null, r: arm|null }
    this.side = null; this.sideScore = { l: 0, r: 0 };
    this.lag = 0; this.lagR = null;
    this.axis = null; this.offset = 0; this.calN = 0; this.spread = null;
    this.rot0 = null;
    this.out = null; this._lastSolve = -1e9; this._agree = [];
  }
  // t: seconds on the computer's clock (after phone clock offset). q: phone orientation quaternion.
  // gyro: [x,y,z] deg/s (rotationRate) or null.
  addPhone(t, q, gyro) { return this.addPhoneUp(t, upOf(q), gyro); }
  addPhoneUp(t, u, gyro) {
    let w = gyro ? Math.hypot(gyro[0], gyro[1], gyro[2]) : null;
    const prev = this.ph[this.ph.length - 1];
    if (w == null && prev && t > prev.t) w = angleBetween(prev.u, u) / (t - prev.t); // no gyro: speed from orientation
    this.ph.push({ t, u, w: w == null ? 0 : w });
    this._trim(this.ph, t);
    return this._fuse(t + this.lag);
  }
  addCamera(t, world) {
    if (!world) { this.cam.push({ t, l: null, r: null }); this._trim(this.cam, t); return; }
    const l = armOf(world, "l"), r = armOf(world, "r");
    this.cam.push({ t, l, r });
    this._trim(this.cam, t);
    if (t - this._lastSolve > 0.5) { this._lastSolve = t; this._solve(); }
  }
  _trim(arr, t) { while (arr.length && t - arr[0].t > this.win * 2) arr.shift(); }

  // Speed series on the camera's timestamps (last `win` seconds). Both are smoothed over ~1/3 s: the camera's
  // frame-to-frame angle is far too noisy to differentiate directly, so its speed is taken across +/-K frames,
  // and the phone's speed is averaged over the same span so the two signals are comparable.
  _speeds(lag, side) {
    const K = 5, tEnd = this.cam.length ? this.cam[this.cam.length - 1].t : 0;
    const pt = this.ph.map((p) => p.t + lag);
    const C = [], cam = { l: [], r: [] }, phone = [];
    for (let i = K; i < this.cam.length - K; i++) {
      const c = this.cam[i];
      if (tEnd - c.t > this.win) continue;
      C.push(c);
      for (const k of side ? [side] : ["l", "r"]) {
        const a = this.cam[i - K][k], b = this.cam[i + K][k];
        cam[k].push(a && b && a.vis >= MIN_VIS && b.vis >= MIN_VIS ? angleBetween(a.fore, b.fore) / (this.cam[i + K].t - this.cam[i - K].t) : null);
      }
      const t0 = this.cam[i - K].t, t1 = this.cam[i + K].t;
      let s = 0, n = 0;
      for (let j = 0; j < pt.length; j++) if (pt[j] >= t0 && pt[j] <= t1) { s += this.ph[j].w; n++; }
      phone.push(n ? s / n : null);
    }
    return { C, phone, cam };
  }
  _solve() {
    if (this.ph.length < 30 || this.cam.length < 30) return;
    // 1. Which hand: correlate phone speed with each forearm's speed.
    const { phone, cam } = this._speeds(this.lag);
    const rl = pearson(phone, cam.l), rr = pearson(phone, cam.r);
    const moving = Math.max(...phone.filter((x) => x != null), 0) > 25; // deg/s: the phone actually moved
    if (moving && (rl != null || rr != null)) {
      for (const [k, r] of [["l", rl], ["r", rr]]) this.sideScore[k] = 0.7 * this.sideScore[k] + 0.3 * (r == null ? 0 : r);
      const best = this.sideScore.l > this.sideScore.r ? "l" : "r", other = best === "l" ? "r" : "l";
      if (this.sideScore[best] > 0.35 && this.sideScore[best] - this.sideScore[other] > 0.15 && best !== this.side) {
        this.side = best; this.axis = null; this.calN = 0; this.rot0 = null; // new hand: recalibrate
      }
    }
    if (!this.side) return;
    // 2. Clock sync: best lag in [-0.4, 0.4] s between the phone's speed and that forearm's speed.
    if (moving) {
      let best = null;
      for (let L = -0.4; L <= 0.4001; L += 1 / 60) {
        const s = this._speeds(L, this.side), r = pearson(s.phone, s.cam[this.side]);
        if (r != null && (!best || r > best.r)) best = { L, r };
      }
      if (best && best.r > 0.5) { this.lag = this.lagR == null ? best.L : 0.7 * this.lag + 0.3 * best.L; this.lagR = best.r; }
    }
    // 3. Calibration: the phone axis whose angle from down best tracks the forearm's, and the grip offset.
    const pt = this.ph.map((p) => p.t + this.lag);
    const pairs = [];
    const tEnd = this.cam[this.cam.length - 1].t;
    for (const c of this.cam) {
      const a = c[this.side];
      if (tEnd - c.t > this.win || !a || a.vis < MIN_VIS) continue;
      let i = pt.findIndex((x) => x >= c.t);
      if (i <= 0 || pt[i] - c.t > 0.05) continue;
      const k = (c.t - pt[i - 1]) / (pt[i] - pt[i - 1]), u0 = this.ph[i - 1].u, u1 = this.ph[i].u;
      pairs.push({ cam: a.incl, u: [u0[0] + (u1[0] - u0[0]) * k, u0[1] + (u1[1] - u0[1]) * k, u0[2] + (u1[2] - u0[2]) * k] });
    }
    if (pairs.length < 40) return;
    const camRange = Math.max(...pairs.map((p) => p.cam)) - Math.min(...pairs.map((p) => p.cam));
    if (camRange < 15 && this.axis) return; // not enough movement to improve on what we have
    let best = null;
    for (const A of AXES) {
      const d = pairs.map((p) => p.cam - axisFromDown(p.u, A.e));
      const m = d.reduce((s, x) => s + x, 0) / d.length;
      const sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / d.length);
      if (!best || sd < best.sd) best = { A, m, sd };
    }
    if (camRange >= 15 || !this.axis) {
      if (!this.axis || this.axis !== best.A.id) { this.axis = best.A.id; this.offset = best.m; }
      else this.offset = 0.5 * this.offset + 0.5 * best.m;
      this.spread = best.sd; this.calN++;
    }
  }
  // The fused reading at phone time t (already lag-shifted).
  _fuse(t) {
    const p = this.ph[this.ph.length - 1];
    if (!this.side || !this.axis || !p) { this.out = { side: this.side, ready: false }; return this.out; }
    const A = AXES.find((x) => x.id === this.axis);
    const phoneIncl = axisFromDown(p.u, A.e);
    // Camera reading at the same instant (nearest frame within 60 ms).
    let cam = null;
    for (let i = this.cam.length - 1; i >= 0; i--) { const c = this.cam[i]; if (Math.abs(c.t - t) <= 0.06 && c[this.side] && c[this.side].vis >= MIN_VIS) { cam = c[this.side]; break; } if (c.t < t - 0.06) break; }
    // Offset drifts slowly toward the camera, only while the arm is fairly still (camera lag matters least).
    const prev = this.ph[this.ph.length - 2], dt = prev ? Math.min(0.2, p.t - prev.t) : 0;
    if (cam && p.w < 40 && dt > 0) this.offset += (cam.incl - phoneIncl - this.offset) * (dt / this.tau);
    const incl = clamp(phoneIncl + this.offset, 0, 180);
    let elbow = null;
    if (cam) {
      const fore = withIncl(cam.fore, incl), toShoulder = cam.upper.map((x) => -x);
      elbow = 180 - angleBetween(toShoulder, fore); // flexion: 0 = straight
      this._agree.push({ t, d: cam.incl - incl });
    }
    while (this._agree.length && t - this._agree[0].t > 5) this._agree.shift();
    const agree = this._agree.length > 10 ? Math.sqrt(this._agree.reduce((s, x) => s + x.d * x.d, 0) / this._agree.length) : null;
    const rollNow = rollAbout(p.u, this.axis);
    if (this.rot0 == null) this.rot0 = rollNow;
    this.out = {
      ready: true, side: this.side, axis: this.axis, offset: this.offset, lag: this.lag,
      forearmIncl: incl, forearmInclCam: cam ? cam.incl : null, forearmInclPhone: phoneIncl,
      elbowFlex: elbow, forearmRot: incl > 25 && incl < 155 ? wrap180(rollNow - this.rot0) : null,
      agree, spread: this.spread, speed: p.w,
    };
    return this.out;
  }
  // Where the phone is in the picture: the middle of the holding hand's landmarks (normalized image coords).
  phoneAt(lm) {
    if (!this.side || !lm) return null;
    const pts = SIDES[this.side].hand.map((i) => lm[i]).filter((p) => p && (p.v == null || p.v >= 0.3));
    if (!pts.length) return null;
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
}

const api = { LimbFusion, upOf, axisFromDown, rollAbout, armOf, withIncl, AXES, pearson };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else { const RC = (root.RC = root.RC || {}); RC.IMU = api; RC.LimbFusion = LimbFusion; }
})(typeof self !== "undefined" ? self : this);
