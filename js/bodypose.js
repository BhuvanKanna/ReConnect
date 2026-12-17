// Body-pose math, shared by the camera page (browser) and the Node tests. No DOM, no MediaPipe here.
//
// Landmarks follow MediaPipe BlazePose (33 points). "World" landmarks are metric 3D with the origin at
// the hip centre; only angles *between* vectors are used, so the axis convention doesn't matter, except
// for "up", which is -y (MediaPipe's y points down). Left/right are the person's own sides.
//
// Also here: smoothing (One Euro filter), and the SyncLog that puts camera frames and phone samples on one
// clock so joint angles and phone tilt can be overlaid and compared.
(function (root) {
"use strict";

const LM = {
  NOSE: 0, L_EAR: 7, R_EAR: 8, L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_PINKY: 17, R_PINKY: 18, L_INDEX: 19, R_INDEX: 20, L_THUMB: 21, R_THUMB: 22, L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28, L_HEEL: 29, R_HEEL: 30, L_FOOT: 31, R_FOOT: 32,
};

// Bones to draw (body only; the face points are noise for rehab).
const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [16, 18], [16, 20], [16, 22],
  [23, 25], [25, 27], [27, 29], [27, 31], [24, 26], [26, 28], [28, 30], [28, 32],
];
const BODY_POINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

// Interior angle at the middle point of three landmarks (180 = straight). `flex` = 180 - interior,
// the usual clinical flexion reading for hinge joints (elbow, knee, wrist, ankle).
const JOINTS = [
  { id: "elbow_l", label: "Left elbow", pts: [11, 13, 15], hinge: true },
  { id: "elbow_r", label: "Right elbow", pts: [12, 14, 16], hinge: true },
  // Shoulder elevation: angle between the trunk (shoulder -> hip) and the upper arm. 0 = arm hanging, 180 = overhead.
  { id: "shoulder_l", label: "Left shoulder", pts: [23, 11, 13] },
  { id: "shoulder_r", label: "Right shoulder", pts: [24, 12, 14] },
  // Hip: angle between trunk (hip -> shoulder) and thigh. 180 = standing straight.
  { id: "hip_l", label: "Left hip", pts: [11, 23, 25], hinge: true },
  { id: "hip_r", label: "Right hip", pts: [12, 24, 26], hinge: true },
  { id: "knee_l", label: "Left knee", pts: [23, 25, 27], hinge: true },
  { id: "knee_r", label: "Right knee", pts: [24, 26, 28], hinge: true },
  { id: "ankle_l", label: "Left ankle", pts: [25, 27, 31] },
  { id: "ankle_r", label: "Right ankle", pts: [26, 28, 32] },
  { id: "wrist_l", label: "Left wrist", pts: [13, 15, 19], hinge: true },
  { id: "wrist_r", label: "Right wrist", pts: [14, 16, 20], hinge: true },
];

const D = 180 / Math.PI;
const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });

// Angle in degrees at b between the rays b->a and b->c. Works with {x,y,z}; z optional (defaults 0).
function angle3(a, b, c) {
  const p = sub({ z: 0, ...a }, { z: 0, ...b }), q = sub({ z: 0, ...c }, { z: 0, ...b });
  const n = len(p) * len(q);
  if (!n) return null;
  return Math.acos(Math.max(-1, Math.min(1, dot(p, q) / n))) * D;
}

const MIN_VIS = 0.5;
const ok = (lm, i) => lm[i] && (lm[i].v == null || lm[i].v >= MIN_VIS);

// All joint angles for one frame. `lm` = 33 world landmarks [{x,y,z,v}]. Joints with a hidden or
// unsure landmark are null, never guessed.
function jointAngles(lm) {
  const out = {};
  for (const j of JOINTS) {
    const [a, b, c] = j.pts;
    const deg = ok(lm, a) && ok(lm, b) && ok(lm, c) ? angle3(lm[a], lm[b], lm[c]) : null;
    out[j.id] = deg;
    if (j.hinge) out[j.id + "_flex"] = deg == null ? null : 180 - deg;
  }
  // Trunk: tilt of the hip-centre -> shoulder-centre line from vertical. Total, side-to-side (lateral)
  // and forward/back, the last two signed (+ = toward the person's right / forward).
  if (ok(lm, 11) && ok(lm, 12) && ok(lm, 23) && ok(lm, 24)) {
    const s = mid(lm[11], lm[12]), h = mid(lm[23], lm[24]);
    const t = sub(s, h), up = [0, -1, 0], n = len(t);
    out.trunk_lean = n ? Math.acos(Math.max(-1, Math.min(1, dot(t, up) / n))) * D : null;
    out.trunk_lateral = Math.atan2(-t[0], -t[1]) * D; // image x grows toward the person's left when facing the camera
    out.trunk_forward = Math.atan2(-t[2], -t[1]) * D;
    // Shoulder-line and hip-line tilt from horizontal (a level pair = 0).
    out.shoulder_tilt = Math.atan2(lm[11].y - lm[12].y, lm[11].x - lm[12].x) * D;
    out.hip_tilt = Math.atan2(lm[23].y - lm[24].y, lm[23].x - lm[24].x) * D;
  } else { out.trunk_lean = out.trunk_lateral = out.trunk_forward = out.shoulder_tilt = out.hip_tilt = null; }
  // Angle between the two thighs: knees apart, or the top leg lifted when lying on one side.
  out.leg_spread = null;
  if (ok(lm, 23) && ok(lm, 24) && ok(lm, 25) && ok(lm, 26)) {
    const p = sub(lm[25], lm[23]), q = sub(lm[26], lm[24]), n = len(p) * len(q);
    if (n) out.leg_spread = Math.acos(Math.max(-1, Math.min(1, dot(p, q) / n))) * D;
  }
  // Segment inclination from vertical in the camera's image plane (0 = pointing down, +/-180 = up). This
  // is the number that compares directly with a phone strapped to that segment.
  const seg = (id, a, b) => { out[id] = ok(lm, a) && ok(lm, b) ? Math.atan2(lm[b].x - lm[a].x, lm[b].y - lm[a].y) * D : null; };
  seg("upperarm_l_incl", 11, 13); seg("upperarm_r_incl", 12, 14);
  seg("forearm_l_incl", 13, 15); seg("forearm_r_incl", 14, 16);
  seg("thigh_l_incl", 23, 25); seg("thigh_r_incl", 24, 26);
  seg("shank_l_incl", 25, 27); seg("shank_r_incl", 26, 28);
  return out;
}

// Which arm is exercising, from the two elbow bends. Starts on the patient's affected side, and changes to the
// other arm only when that one is clearly moving while this one is still, or this one can't be seen for a second.
class ArmPicker {
  constructor(side, moving = 25, still = 10) { this.moving = moving; this.still = still; this.side = side === "left" ? "l" : "r"; this.h = []; this.seenAt = null; }
  // l, r: degrees or null; t: seconds. Returns { side: "l" | "r", v } (v null while that arm is hidden).
  pick(l, r, t) {
    const now = { l, r }, last = this.h[this.h.length - 1];
    if (!last || t > last.t) { this.h.push({ t, l, r }); while (t - this.h[0].t > 4) this.h.shift(); }
    if (this.seenAt == null || now[this.side] != null) this.seenAt = t;
    const other = this.side === "l" ? "r" : "l";
    const range = (k) => { const v = this.h.map((x) => x[k]).filter((x) => x != null); return v.length > 2 ? Math.max(...v) - Math.min(...v) : 0; };
    if (now[other] != null && (t - this.seenAt > 1 || (range(other) > this.moving && range(this.side) < this.still))) { this.side = other; this.seenAt = t; }
    return { side: this.side, v: now[this.side] };
  }
}

// ---- One Euro filter (Casiez et al.): smooth when still, responsive when moving.
class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.05, dCutoff = 1) { this.mc = minCutoff; this.beta = beta; this.dc = dCutoff; this.x = null; this.dx = 0; this.t = null; }
  static alpha(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filter(v, t) {
    if (this.x == null || t <= this.t) { this.x = v; this.t = t; return v; }
    const dt = t - this.t;
    const dv = (v - this.x) / dt;
    this.dx += OneEuro.alpha(this.dc, dt) * (dv - this.dx);
    const cut = this.mc + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cut, dt) * (v - this.x);
    this.t = t;
    return this.x;
  }
  reset() { this.x = null; this.t = null; this.dx = 0; }
}

// Smooths a whole 33-point landmark list; t in seconds.
class PoseSmoother {
  constructor(minCutoff, beta) { this.f = []; this.mc = minCutoff; this.beta = beta; }
  apply(lm, t) {
    return lm.map((p, i) => {
      const f = (this.f[i] = this.f[i] || [new OneEuro(this.mc, this.beta), new OneEuro(this.mc, this.beta), new OneEuro(this.mc, this.beta)]);
      return { x: f[0].filter(p.x, t), y: f[1].filter(p.y, t), z: f[2].filter(p.z, t), v: p.v };
    });
  }
  reset() { this.f = []; }
}

// ---- Time alignment
function interp(ts, vs, t, maxGap) {
  // ts ascending. Linear interpolation; null outside the data or across a gap longer than maxGap seconds.
  const n = ts.length;
  if (!n || t < ts[0] - 1e-9 || t > ts[n - 1] + 1e-9) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  const t0 = ts[lo], t1 = ts[hi], v0 = vs[lo], v1 = vs[hi];
  if (v0 == null || v1 == null) return null;
  if (t1 === t0) return v0;
  if (maxGap && t1 - t0 > maxGap) return null;
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

function zscore(a) {
  const v = a.filter((x) => x != null);
  if (v.length < 3) return null;
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length);
  if (sd < 1e-6) return null;
  return a.map((x) => (x == null ? null : (x - m) / sd));
}

// Records camera frames and phone samples on one clock (seconds, the computer's performance.now()/1000).
//
// Phone messages are stamped with the phone's own clock (m.t, ms) when it sends them, and with our clock
// when they arrive. The smallest (arrival - sent) seen recently is the best estimate of the clock offset,
// since it contains the least network delay. That leaves one-way latency (a few tens of ms) as the error,
// which estimateLag() can then measure against the camera and remove.
class SyncLog {
  constructor(opts = {}) {
    this.keepLandmarks = !!opts.keepLandmarks;
    this.clear();
  }
  clear() {
    this.pose = []; // { t, a: {id: deg|null}, w?: [...] }
    this.phone = []; // { tr, tp, b, g, a, mag, pitch, roll, yaw }
    this.offset = null; // phone-clock -> computer-clock seconds
    this._off = [];
    this.lag = 0; // extra seconds added to phone times after estimateLag()
  }
  addPose(t, angles, world) {
    const r = { t, a: angles };
    if (this.keepLandmarks && world) r.w = world.map((p) => [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4), +(p.v == null ? 1 : p.v).toFixed(2)]);
    this.pose.push(r);
  }
  // recv: seconds on our clock when the message arrived; m: the message ({t: phone ms, b, g, a, mag});
  // tilt: optional { pitch, roll, yaw } already computed from the calibrated rest pose.
  addPhone(recv, m, tilt) {
    const sent = m.t != null ? m.t / 1000 : null;
    let tp = recv;
    if (sent != null) {
      this._off.push(recv - sent);
      if (this._off.length > 300) this._off.shift();
      this.offset = Math.min(...this._off);
      tp = sent + this.offset;
    }
    this.phone.push({ tr: recv, tp, b: m.b, g: m.g, a: m.a, mag: m.mag, pitch: tilt ? tilt.pitch : null, roll: tilt ? tilt.roll : null, yaw: tilt ? tilt.yaw : null });
  }
  phoneSeries(key) { return { t: this.phone.map((p) => p.tp + this.lag), v: this.phone.map((p) => p[key]) }; }
  poseSeries(id) { return { t: this.pose.map((p) => p.t), v: this.pose.map((p) => (p.a[id] == null ? null : p.a[id])) }; }

  // Find the shift (seconds) to add to phone times so a phone signal best lines up with a camera joint
  // signal. Cross-correlates both on a common grid. Returns { lag, r } (r signed: negative means the two
  // run in opposite directions, which is normal, e.g. phone pitch vs. a flexion angle), or null if there
  // isn't enough movement in both.
  estimateLag(poseId, phoneKey, opts = {}) {
    const maxLag = opts.maxLag || 1, hz = opts.hz || 30, gap = opts.maxGap || 0.25;
    const ps = this.poseSeries(poseId);
    const raw = { t: this.phone.map((p) => p.tp), v: this.phone.map((p) => p[phoneKey]) };
    if (ps.t.length < hz || raw.t.length < hz) return null;
    const t0 = Math.max(ps.t[0], raw.t[0] + maxLag * 0), t1 = Math.min(ps.t[ps.t.length - 1], raw.t[raw.t.length - 1]);
    if (t1 - t0 < 3 + 2 * maxLag) return null;
    const grid = [];
    for (let t = t0 + maxLag; t < t1 - maxLag; t += 1 / hz) grid.push(t);
    const cam = zscore(grid.map((t) => interp(ps.t, ps.v, t, gap)));
    if (!cam) return null;
    let best = null;
    const steps = Math.round(maxLag * hz);
    for (let k = -steps; k <= steps; k++) {
      const L = k / hz;
      const ph = zscore(grid.map((t) => interp(raw.t, raw.v, t - L, gap)));
      if (!ph) continue;
      let s = 0, n = 0;
      for (let i = 0; i < grid.length; i++) if (cam[i] != null && ph[i] != null) { s += cam[i] * ph[i]; n++; }
      if (n < grid.length * 0.5) continue;
      const r = s / n;
      if (!best || Math.abs(r) > Math.abs(best.r)) best = { lag: L, r, n };
    }
    return best;
  }

  // One row per camera frame, with the phone's values interpolated to that instant.
  rows(phoneKeys = ["pitch", "roll", "yaw", "mag"]) {
    const series = {};
    for (const k of phoneKeys) series[k] = this.phoneSeries(k);
    const t0 = this.pose.length ? this.pose[0].t : 0;
    return this.pose.map((p) => {
      const row = { t: +(p.t - t0).toFixed(4), ...p.a };
      for (const k of phoneKeys) row["phone_" + k] = interp(series[k].t, series[k].v, p.t, 0.25);
      return row;
    });
  }
  toCSV(phoneKeys) {
    const rows = this.rows(phoneKeys);
    if (!rows.length) return "";
    const cols = []; // union of keys in first-seen order (per-view columns can appear after the first frame)
    { const seen = new Set(); for (const r of rows) for (const k in r) if (!seen.has(k)) { seen.add(k); cols.push(k); } }
    const fmt = (v) => (v == null || Number.isNaN(v) ? "" : typeof v === "number" ? +v.toFixed(3) : v);
    return [cols.join(","), ...rows.map((r) => cols.map((c) => fmt(r[c])).join(","))].join("\n");
  }
  toJSON() {
    return { version: 1, offset: this.offset, lag: this.lag, pose: this.pose, phone: this.phone };
  }
}

// Range-of-motion summary for one joint series: min, max, and the span (what a therapist reads as "ROM").
function rom(values) {
  const v = values.filter((x) => x != null && Number.isFinite(x));
  if (!v.length) return null;
  const min = Math.min(...v), max = Math.max(...v);
  return { min, max, span: max - min, n: v.length };
}

const api = { LM, BONES, BODY_POINTS, JOINTS, angle3, jointAngles, ArmPicker, OneEuro, PoseSmoother, SyncLog, interp, zscore, rom, MIN_VIS };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else (root.RC = root.RC || {}).Body = api;
})(typeof self !== "undefined" ? self : this);
