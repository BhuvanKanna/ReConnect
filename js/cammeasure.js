// Body measurements for camera-played exercises (RC.CamMeasure). Pure math on one camera frame, shared by the
// browser and the Node tests (tests/cammeasure.test.js). No DOM, no MediaPipe.
//
// A frame is what js/camera.js makes: { lm, world, angles, angles2d, width, height }.
//   lm     33 picture landmarks, x and y from 0 to 1 (x to the right of the picture, y down). Not mirrored: the
//          person's right side is on the picture's left when they face the camera.
//   world  the same 33 points in metres (MediaPipe's 3D estimate), same axes, z away from the camera.
// `s` is the side being measured: "l" or "r" (the person's own left or right).
//
// Every measurement is in real degrees from an anatomical zero (arm hanging = 0, wrist straight = 0, head facing
// the camera = 0...), so a game's target and its animation can use the same number the patient's body makes.
// A value is null when a point it needs is hidden or unsure: never guessed.
(function (root) {
"use strict";
const D = 180 / Math.PI, MIN_VIS = 0.5;
const ok = (P, i) => !!(P && P[i] && (P[i].v == null || P[i].v >= MIN_VIS));
const all = (P, ...ix) => ix.every((i) => ok(P, i));
const pick = (s, l) => (s === "l" ? l : l + 1); // landmark pairs: left index, right = left + 1
const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const n = Math.hypot(a[0], a[1], a[2]); return n ? [a[0] / n, a[1] / n, a[2] / n] : null; };
const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = (d) => ((d + 540) % 360) - 180;
// Picture points with x scaled to the picture's shape, so picture angles are true angles.
const flat = (f) => { const k = (f.width || 16) / (f.height || 9); return f.lm.map((p) => p && { x: p.x * k, y: p.y, z: 0, v: p.v }); };
const L = { NOSE: 0, EYE_L: 2, EYE_R: 5, EAR_L: 7, MOUTH_L: 9, SH_L: 11, EL_L: 13, WR_L: 15, PI_L: 17, IN_L: 19, TH_L: 21, HIP_L: 23, KN_L: 25, AN_L: 27, HE_L: 29, FT_L: 31 };

// ---- facing: is the person side-on to the camera? (the shoulders look narrow next to the trunk or the face)
function sideOn(f) {
  const P = flat(f);
  if (!all(P, 11, 12)) return ok(P, 11) !== ok(P, 12); // one shoulder hidden: side-on
  const sw = Math.hypot(P[11].x - P[12].x, P[11].y - P[12].y);
  if (all(P, 23, 24)) {
    const tl = Math.hypot((P[11].x + P[12].x - P[23].x - P[24].x) / 2, (P[11].y + P[12].y - P[23].y - P[24].y) / 2);
    return tl > 0 && sw / tl < 0.45;
  }
  if (!ok(P, 0)) return false;
  const nh = (P[11].y + P[12].y) / 2 - P[0].y; // seated at a table, hips hidden: compare with the nose height
  return nh > 0 && sw / nh < 0.9;
}

// ---- arm
// Shoulder elevation: angle between the trunk and the upper arm, in any direction. 0 = arm hanging, 90 = level
// with the shoulder, 180 = straight up. Measured in the picture when that is reliable (`plane` "2d"), else 3D.
function elevation(f, s, plane) {
  // Measured from the body's centre line (hips' middle -> shoulders' middle), not from the shoulder to the hip on the
  // same side: the hips are narrower than the shoulders, so that line leans out and an arm hanging would read ~11.
  const P = plane === "2d" ? flat(f) : f.world, sh = pick(s, L.SH_L), el = pick(s, L.EL_L);
  if (!P || !all(P, 11, 12, sh, el)) return null;
  const sm = mid(P[11], P[12]);
  const down = all(P, 23, 24) ? norm(sub(mid(P[23], P[24]), sm)) : [0, 1, 0]; // seated at a table: straight down
  const arm = norm(sub(P[el], P[sh]));
  if (!down || !arm) return null;
  return Math.acos(clamp(dot(down, arm), -1, 1)) * D;
}
// Elbow bend: 0 = straight, 90 = right angle, about 140 = hand at the shoulder.
function elbow(f, s, plane) { const A = plane === "2d" ? f.angles2d : f.angles; return A ? A[`elbow_${s}_flex`] : null; }

// Where the hand is, as a share of arm length, measured from a comfortable middle point in front of the chest.
// x: + = toward the right of the (mirrored) screen, y: + = up. The scale is the shoulder width, which stays the
// same size when the arm reaches toward the camera (the arm itself would look shorter).
function hand(f, s) {
  const P = flat(f), sh = pick(s, L.SH_L), wr = pick(s, L.WR_L), ix = pick(s, L.IN_L);
  if (!all(P, 11, 12, wr)) return null;
  const sw = Math.hypot(P[11].x - P[12].x, P[11].y - P[12].y);
  if (!(sw > 0.02)) return null;
  const arm = sw * 1.5, h = ok(P, ix) ? mid(P[wr], P[ix]) : P[wr];
  // middle point: in front of the lower chest, a little toward the body's centre from this shoulder
  const cx = P[sh].x * 0.6 + (P[11].x + P[12].x) / 2 * 0.4, cy = P[sh].y + sw * 0.55;
  return { x: -(h.x - cx) / arm, y: -(h.y - cy) / arm }; // picture x is mirrored on screen
}
// Where the mouth is in the picture, worked out from the eyes and the nose: a cup or a hand in front of the lips hides
// the mouth's own points long before it hides those. The mouth sits below the nose, in line with the eyes' middle and
// the nose, about three quarters as far again (so it follows a tilted head). Without the eyes: just under the nose.
// With the face covered for a moment: where it was, carried along by the shoulders (`st`, one object per session).
function mouthAt(f, st) {
  const P = flat(f), sh = all(P, 11, 12), eyes = all(P, 2, 5);
  const sw = sh ? Math.hypot(P[11].x - P[12].x, P[11].y - P[12].y) : eyes ? Math.hypot(P[2].x - P[5].x, P[2].y - P[5].y) * 5.7 : 0;
  if (!(sw > 0.02)) return null;
  const sm = sh ? mid(P[11], P[12]) : null;
  let m = null;
  if (ok(P, 0) && eyes) { const e = mid(P[2], P[5]); m = { x: P[0].x + (P[0].x - e.x) * 0.75, y: P[0].y + (P[0].y - e.y) * 0.75 }; }
  else if (ok(P, 0)) m = { x: P[0].x, y: P[0].y + sw * 0.08 };
  if (m && sm && st) st.face = { x: (m.x - sm.x) / sw, y: (m.y - sm.y) / sw };
  else if (!m && sm && st && st.face) m = { x: sm.x + st.face.x * sw, y: sm.y + st.face.y * sw };
  return m && { x: m.x, y: m.y, sw };
}
// Hand from its resting place to the mouth, facing the camera: 0 = resting, 1 = at the mouth. Measured as the distance
// between the hand and the mouth in shoulder widths, so it works whatever path the hand takes. Resting is the furthest
// the hand has been (easing in slowly, in case one reading was wrong); "at the mouth" leaves room for the cup.
const AT_MOUTH = 0.4;
function handToMouth(f, s, st) {
  const P = flat(f), wr = pick(s, L.WR_L), ix = pick(s, L.IN_L), m = mouthAt(f, st);
  if (!m || !ok(P, wr)) return null;
  const h = ok(P, ix) ? mid(P[wr], P[ix]) : P[wr], d = Math.hypot(h.x - m.x, h.y - m.y) / m.sw, t = f.t || 0;
  const dt = st.cupT == null ? 0 : clamp(t - st.cupT, 0, 0.5); st.cupT = t;
  st.cupRest = Math.max(d, 1, (st.cupRest || 1.1) - 0.02 * dt);
  return clamp((st.cupRest - d) / (st.cupRest - AT_MOUTH), 0, 1.2);
}
// Arm swinging side to side while hanging (pendulum): angle of the shoulder->wrist line from straight down, in
// the picture. + = toward the right of the (mirrored) screen.
function armSwing(f, s) {
  const P = flat(f), sh = pick(s, L.SH_L), wr = pick(s, L.WR_L);
  if (!all(P, sh, wr)) return null;
  return -Math.atan2(P[wr].x - P[sh].x, P[wr].y - P[sh].y) * D;
}
// Horizontal angle of a limb segment from straight ahead (toward the camera), + = out to that arm's side.
// With the elbow tucked in and bent: the forearm swinging out (shoulder outward rotation). With the arm raised:
// how far it has swept out to the side.
function outward(f, s, a, b) {
  const W = f.world; if (!all(W, a, b)) return null;
  const v = sub(W[b], W[a]), fwd = -v[2], out = s === "r" ? -v[0] : v[0];
  if (Math.hypot(fwd, out) < 0.03) return null; // pointing straight up or down: no horizontal direction
  return Math.atan2(out, fwd) * D;
}
const forearmOut = (f, s) => outward(f, s, pick(s, L.EL_L), pick(s, L.WR_L));
// The same turn (shoulder rotation with the elbow tucked in), for someone facing the camera, from the picture: the
// forearm points at the camera, where the 3D estimate is weakest, but its sideways reach is easy to see. The wrist's
// sideways distance from the elbow over the forearm's length (about 0.85 of the upper arm, which hangs straight
// down and so shows its full length) is the sine of the turn. + = out to that arm's side. Side-on: the 3D estimate.
// `side`: whether the person is side-on, when the caller already knows (so one odd reading can't change the method).
function forearmTurn(f, s, side = sideOn(f)) {
  if (side) return forearmOut(f, s);
  const P = flat(f), sh = pick(s, L.SH_L), el = pick(s, L.EL_L), wr = pick(s, L.WR_L);
  if (!all(P, sh, el, wr)) return null;
  const upper = Math.hypot(P[el].x - P[sh].x, P[el].y - P[sh].y);
  if (!(upper > 0.02)) return null;
  const dx = P[wr].x - P[el].x, out = s === "r" ? -dx : dx; // the person's right side is the picture's left
  return Math.asin(clamp(out / (upper * 0.85), -1, 1)) * D;
}
// Which way a side-on person faces in the picture: +1 = toward the picture's right. From the nose, which is ahead of
// the ears.
function facing(P) {
  const e = ok(P, 7) && ok(P, 8) ? mid(P[7], P[8]) : ok(P, 7) ? P[7] : ok(P, 8) ? P[8] : null;
  return e && ok(P, 0) ? Math.sign(P[0].x - e.x) || 1 : 1;
}
// Pushing the hand away from the chest: how far the wrist is in front of its own shoulder, as a share of the arm's
// length x 100. About 10 to 35 with the hand at the chest, 100 with the arm straight out at shoulder height, 0 with the
// arm hanging. A place, not a speed, so it can't jump the way a speed worked out from two readings does. Side-on
// (best): in the picture, where the arm's length is the longest it has looked lately. Facing: the 3D estimate.
function pushReach(f, s, side, st) {
  const sh = pick(s, L.SH_L), el = pick(s, L.EL_L), wr = pick(s, L.WR_L), P = side ? flat(f) : f.world;
  if (!all(P, sh, el, wr)) return null;
  const len = norm3(sub(P[el], P[sh])) + norm3(sub(P[wr], P[el]));
  // an elbow held out to the side looks shorter than it is: the arm is never shorter than the trunk (shoulder to hip)
  const hip = sh + 12, trunk = ok(P, hip) ? norm3(sub(P[hip], P[sh])) : 0;
  const k = side ? "arm2" : "arm3", arm = (st[k] = Math.max(len, (st[k] || 0) * 0.9995, trunk));
  if (!(arm > 0.02)) return null;
  if (!side) return clamp((P[sh].z - P[wr].z) / arm, -0.2, 1.1) * 100;
  // which way the person faces settles over several readings, so a badly seen face can't turn the push around
  st.face2 = clamp((st.face2 || 0) + facing(P) * 0.2, -1, 1);
  return clamp(((P[wr].x - P[sh].x) * (Math.sign(st.face2) || 1)) / arm, -0.2, 1.1) * 100;
}
// Shoulder-blade squeeze, facing the camera with the elbows bent: how far the fists have come apart, 0 = together in
// front of the belly (elbows forward), 100 = beside the body (elbows back). A camera in front can't see an elbow go
// behind the back, but it sees the fists part as the elbows go. Both hands are tracked; the slower side holds the score
// back, and the side being trained has to do at least its share. Arms hanging straight down score 0: elbows stay bent.
function fistsApart(f, s) {
  const P = flat(f); if (!all(P, 11, 12, 15, 16)) return null;
  const sw = Math.abs(P[11].x - P[12].x), mx = (P[11].x + P[12].x) / 2; if (!(sw > 0.05)) return null;
  const out = (k) => {
    const wr = pick(k, L.WR_L), el = pick(k, L.EL_L);
    if (ok(P, el) && P[wr].y - P[el].y > sw * 0.5) return 0;
    const h = ((k === "l" ? 1 : -1) * (P[wr].x - mx)) / (sw / 2); // 0 = the body's middle, 1 = under the shoulder
    return clamp((h - 0.35) / 0.75, 0, 1.3) * 100;
  };
  const own = out(s), other = out(s === "l" ? "r" : "l");
  return Math.min((own + other) / 2, own / 0.6, other / 0.4);
}
// Fist pushed forward from the shoulder blade (serratus punch, arm straight out in front): how far the wrist is in
// front of the trunk, as a share of the arm's length x 100. The trunk is the hips (or, seated at a table, the ears),
// so leaning or reaching with the shoulder blade both count, which the repetition counter then sees as a change.
// Side-on in the picture (best); facing the camera, the 3D estimate.
// `st` (optional, one per session): which way a side-on person faces settles over several readings, as for Push Away,
// so one badly seen nose can't turn the reach around for a frame (Dec 30 2026).
function punchReach(f, s, st) {
  const sh = pick(s, L.SH_L), el = pick(s, L.EL_L), wr = pick(s, L.WR_L), side = sideOn(f), P = side ? flat(f) : f.world;
  if (!all(P, sh, el, wr)) return null;
  const arm = Math.hypot(P[el].x - P[sh].x, P[el].y - P[sh].y, side ? 0 : P[el].z - P[sh].z) + Math.hypot(P[wr].x - P[el].x, P[wr].y - P[el].y, side ? 0 : P[wr].z - P[el].z);
  if (!(arm > 0.02)) return null;
  const ref = all(P, 23, 24) ? mid(P[23], P[24]) : all(P, 7, 8) ? mid(P[7], P[8]) : ok(P, 0) ? P[0] : null;
  if (!ref) return null;
  let dir = side ? facing(P) : 1;
  if (side && st) { if (st.pfT !== f.t) { st.pfT = f.t; st.pface = clamp((st.pface || 0) + dir * 0.2, -1, 1); } dir = Math.sign(st.pface) || dir; }
  const fwd = side ? (P[wr].x - ref.x) * dir : ref.z - P[wr].z;
  return (fwd / arm) * 100;
}
const armOut = (f, s) => outward(f, s, pick(s, L.SH_L), pick(s, L.WR_L));

// ---- wrist and forearm (3D; MediaPipe Pose's hand points are coarse, so these are approximate)
// The hand's frame: f = forearm direction, h = hand direction (wrist -> knuckles), rad = toward the thumb side
// (pinky -> index), n = out of the back of the hand.
// `ha` (optional): the hand's own directions from the hand tracker ({ h, r } from RC.HandMeasure.axes), which see
// the knuckles far better than the body model's three hand points. The forearm always comes from the body model.
function handFrame(f, s, ha) {
  const W = f.world, el = pick(s, L.EL_L), wr = pick(s, L.WR_L), pi = pick(s, L.PI_L), ix = pick(s, L.IN_L);
  if (!all(W, el, wr) || (!ha && !all(W, pi, ix))) return null;
  const fa = norm(sub(W[wr], W[el]));
  const h = ha ? ha.h : norm(sub(mid(W[pi], W[ix]), W[wr])), r0 = ha ? ha.r : norm(sub(W[ix], W[pi]));
  if (!fa || !h || !r0) return null;
  // radial direction, made square to the forearm
  const rad = norm(r0.map((x, i) => x - dot(r0, fa) * fa[i]));
  if (!rad) return null;
  // back of the hand: forearm-cross-radial points out of the right hand's back; the left hand is a mirror image
  let n = norm(cross(fa, rad)); if (!n) return null;
  if (s === "l") n = n.map((x) => -x);
  return { fa, h, rad, n };
}
// Wrist bend: + = extension (back of the hand up toward the forearm), - = flexion (curling the palm in).
function wristFlex(f, s, ha) { const q = handFrame(f, s, ha); return q ? Math.atan2(dot(q.h, q.n), dot(q.h, q.fa)) * D : null; }
// Side-to-side wrist bend: + = toward the thumb (radial), - = toward the little finger (ulnar).
function wristDev(f, s, ha) { const q = handFrame(f, s, ha); return q ? Math.atan2(dot(q.h, q.rad), dot(q.h, q.fa)) * D : null; }
// Forearm rotation from the handshake position (thumb up = 0): + = turning the palm down (pronation),
// - = turning the palm up (supination). Measured as where the thumb side points, around the forearm.
function forearmRot(f, s, ha) {
  const q = handFrame(f, s, ha); if (!q) return null;
  const up = [0, -1, 0], u = norm(up.map((x, i) => x - dot(up, q.fa) * q.fa[i]));
  if (!u) return null; // forearm pointing straight up or down
  const sgn = s === "r" ? 1 : -1; // pronation turns the right thumb toward the body's left, the left thumb toward its right
  return sgn * Math.atan2(dot(cross(q.rad, u), q.fa), dot(q.rad, u)) * D;
}
// Both hands on an imaginary steering wheel: angle of the line between the wrists. + = turning clockwise as the
// patient sees it (right hand going down).
function wheel(f) {
  const P = flat(f); if (!all(P, 15, 16)) return null;
  return Math.atan2(P[16].y - P[15].y, Math.abs(P[15].x - P[16].x)) * D;
}

// ---- trunk
// Forward lean: + = forward, - = back, from upright. In the picture when side-on (most accurate), else 3D.
function trunkForward(f) {
  if (sideOn(f)) {
    const P = flat(f); if (!all(P, 11, 12, 23, 24)) return f.angles ? f.angles.trunk_forward : null;
    const s = mid(P[11], P[12]), h = mid(P[23], P[24]), face = ok(P, 0) ? Math.sign(P[0].x - s.x) || 1 : 1;
    return Math.atan2((s.x - h.x) * face, h.y - s.y) * D;
  }
  return f.angles ? f.angles.trunk_forward : null;
}
// Side bend: + = toward the patient's right, measured in the picture (facing the camera).
function trunkSide(f) {
  const P = flat(f); if (!all(P, 11, 12, 23, 24)) return null;
  const s = mid(P[11], P[12]), h = mid(P[23], P[24]);
  return Math.atan2(h.x - s.x, h.y - s.y) * D; // the person's right is the picture's left: shoulders moving left = + (right)
}
// Trunk rotation: + = turning toward the patient's right. The shoulder line's turn compared with the hips' (or with
// the camera, when the hips are hidden behind a table).
function trunkTurn(f) {
  const W = f.world; if (!all(W, 11, 12)) return null;
  const ang = (a, b) => Math.atan2(W[a].z - W[b].z, W[a].x - W[b].x) * D; // left point minus right point
  const sh = ang(11, 12);
  return wrap(sh - (all(W, 23, 24) ? ang(23, 24) : 0)) * -1;
}
// Sideways weight shift: how far the hip centre has moved over the feet, as a share of hip width, + = right.
function weightShift(f) {
  const P = flat(f); if (!all(P, 23, 24)) return null;
  const hc = mid(P[23], P[24]), hw = Math.abs(P[23].x - P[24].x); if (!(hw > 0.02)) return null;
  const base = all(P, 27, 28) ? mid(P[27], P[28]).x : all(P, 11, 12) ? mid(P[11], P[12]).x : null;
  if (base == null) return null;
  return -(hc.x - base) / hw;
}

// ---- head (relative to the shoulders, so turning the whole body doesn't count as turning the head)
// Turn: + = toward the patient's right.
function headTurn(f) {
  const W = f.world; if (!all(W, 7, 8)) return null;
  const ears = Math.atan2(W[7].z - W[8].z, W[7].x - W[8].x) * D, sh = all(W, 11, 12) ? Math.atan2(W[11].z - W[12].z, W[11].x - W[12].x) * D : 0;
  return wrap(ears - sh) * -1;
}
// Nod: raw angle of the ear -> nose line from level (+ = looking up). Looking straight ahead reads about -10 to
// +10 depending on the face, so games subtract the reading at the start of the exercise.
function headPitch(f) {
  const W = f.world; if (!all(W, 0, 7, 8)) return null;
  const e = mid(W[7], W[8]), v = sub(W[0], e);
  return Math.atan2(-v[1], Math.hypot(v[0], v[2])) * D;
}
// Ear toward the shoulder: tilt of the eye line in the picture, + = right ear toward the right shoulder. Measured
// against the shoulder line (Dec 30 2026), like the head's turn, so leaning the whole body to the side, the usual way
// to make this one easier, doesn't count as tipping the head.
// eyeLine: the eye line's own tilt in the picture, against level.
function eyeLine(f) {
  const P = flat(f);
  const [a, b] = all(P, 2, 5) ? [2, 5] : all(P, 7, 8) ? [7, 8] : [null, null];
  return a == null ? null : Math.atan2(P[b].y - P[a].y, P[a].x - P[b].x) * D; // the right eye (b) is on the picture's left
}
function headTilt(f) {
  const P = flat(f), eyes = eyeLine(f);
  if (eyes == null) return null;
  const sh = all(P, 11, 12) ? Math.atan2(P[12].y - P[11].y, P[11].x - P[12].x) * D : 0;
  return wrap(eyes - sh);
}

// Shrug: how high one shoulder sits, as the gap from it up to the head in the picture, in shoulder widths, negated and
// x 100: raising that shoulder makes it bigger. The number itself depends on the face and neck, so it is only used as a
// change. `ref` is the pair of head points to measure from ("ears" or "eyes"); keep to one pair, as they differ.
function shoulderRise(f, s, ref = "ears") {
  const P = flat(f), sh = pick(s, L.SH_L), [a, b] = ref === "eyes" ? [2, 5] : [7, 8];
  if (!all(P, 11, 12, a, b)) return null;
  const w = Math.abs(P[11].x - P[12].x); if (!(w > 0.05)) return null;
  return (-(P[sh].y - mid(P[a], P[b]).y) / w) * 100;
}
// One shoulder's shrug from where it rests (0), for the side being trained. The other shoulder can't earn it: when it
// rises further than the trained one, the difference is taken off (the body model drags both up a little together).
// The resting place follows the patient: down at once when they settle lower, up slowly.
function shrugOf(f, s, st) {
  const ref = (st.headRef = st.headRef || (shoulderRise(f, s) != null ? "ears" : "eyes")), t = f.t || 0;
  const own = shoulderRise(f, s, ref), other = shoulderRise(f, s === "l" ? "r" : "l", ref);
  if (own == null || other == null) return null;
  const dt = st.shT == null ? 0 : clamp(t - st.shT, 0, 0.5); st.shT = t;
  const q = (st.shQ = st.shQ || []);
  if (q.length < 12) { // starting: the middle of the first readings is rest
    q.push([own, other]); const m = (i) => q.map((x) => x[i]).sort((a, b) => a - b)[q.length >> 1];
    st.sh0 = [m(0), m(1)]; return 0;
  }
  const rise = [own, other].map((v, i) => { const d = v - st.sh0[i]; st.sh0[i] += d * (1 - Math.exp(-dt / (d < 0 ? 0.7 : 25))); return v - st.sh0[i]; });
  return rise[0] - Math.max(0, rise[1] - rise[0]);
}

// ---- form checks (asked for by Spero Rehab's therapists, Dec 2026): the ways a patient makes a movement easier without
// the joint being trained doing it. Shoulder flexion gets "cheated" by hiking the shoulder, leaning, bending the elbow
// or swinging the arm out to the side; a shoulder rotation by letting the elbow leave the side.
// Which way the upper arm points around the body, from above: 0 = straight in front (flexion), 90 = straight out to
// that arm's side (abduction). From the 3D estimate, measured against the shoulder line, so it doesn't matter where
// the camera is. null while the arm hangs or points straight up (no direction to speak of).
function armPlane(f, s) {
  const W = f.world, sh = pick(s, L.SH_L), el = pick(s, L.EL_L);
  if (!W || !all(W, 11, 12, sh, el)) return null;
  const left = norm(sub(W[11], W[12])); if (!left) return null;
  const up0 = all(W, 23, 24) ? norm(sub(mid(W[11], W[12]), mid(W[23], W[24]))) : [0, -1, 0];
  const up = up0 && norm(up0.map((x, i) => x - dot(up0, left) * left[i])); if (!up) return null;
  const fwd = cross(left, up), a = sub(W[el], W[sh]);
  const out = dot(a, left) * (s === "l" ? 1 : -1), ahead = dot(a, fwd);
  if (Math.hypot(out, ahead) < 0.35 * norm3(a)) return null;
  return Math.atan2(out, ahead) * D;
}
// Side lean: from the picture when facing the camera, else the 3D estimate.
const trunkLateral = (f) => (sideOn(f) ? (f.angles ? f.angles.trunk_lateral : null) : trunkSide(f));
// Each check: what is measured, when it counts as a problem, and what the patient is told. The limits are first guesses,
// to be tuned with therapists (a raised arm lifts the shoulder point a little by itself, so `hike` allows some).
const FORM = {
  hike: { say: "Keep your shoulder down", short: "Shoulder hike", read: (f, s, st) => shrugOf(f, s, (st.hk = st.hk || {})), bad: (v) => v > 12 },
  lean: { say: "Sit up straight, don't lean", short: "Leaning", read: (f, s, st) => {
    const a = trunkForward(f), b = trunkLateral(f); if (a == null || b == null) return null;
    const q = (st.lq = st.lq || []);
    if (q.length < 15) { q.push([a, b]); const m = (i) => q.map((x) => x[i]).sort((x, y) => x - y)[q.length >> 1]; st.l0 = [m(0), m(1)]; return 0; }
    return Math.max(Math.abs(a - st.l0[0]), Math.abs(b - st.l0[1]));
  }, bad: (v) => v > 12 },
  elbow: { say: "Keep your elbow straight", short: "Elbow bent", read: (f, s, st) => elbow(f, s, st.plane), bad: (v) => v > 30 },
  forward: { say: "Lift it in front of you, not out to the side", short: "Out to the side", read: (f, s, st) => {
    const e = elevation(f, s, "3d"); return e == null || e < 45 ? 0 : armPlane(f, s);
  }, bad: (v) => v > 40 },
  tucked: { say: "Keep your elbow at your side", short: "Elbow left the side", read: (f, s) => elevation(f, s, "3d"), bad: (v) => v > 35 },
  // Shoulder Shrugs (Dec 30 2026): the shrug is read against the ears, so tipping the ear down toward the shoulder
  // looks like a shrug. How far the head has tipped since the start, in degrees.
  headtilt: { say: "Keep your head level", short: "Head tipped", read: (f, s, st) => {
    const v = eyeLine(f); if (v == null) return null; // the eyes against level: a shrug tips the shoulder line itself
    const q = (st.htq = st.htq || []);
    if (q.length < 15) { q.push(v); st.ht0 = q.slice().sort((a, b) => a - b)[q.length >> 1]; return 0; }
    return Math.abs(v - st.ht0);
  }, bad: (v) => v > 10 },
  // legs (Dec 2026). Same rule: first guesses, to be tuned with therapists.
  standlean: { say: "Stand tall, don't lean", short: "Leaning", read: (f, s, st) => FORM.lean.read(f, s, (st.sl = st.sl || {})), bad: (v) => v > 12 },
  knee: { say: "Keep your knee straight", short: "Knee bent", read: (f, s, st) => knee(f, s, st.plane), bad: (v) => v > 25 },
  thigh: { say: "Keep your knee pointing down", short: "Thigh came forward", read: hipBend, bad: (v) => v > 25 },
  roll: { say: "Keep your hips stacked, don't roll back", short: "Hips rolled", read: (f, s, st) => pelvisRoll(f, st), bad: (v) => v > 20 },
  feet: { say: "Keep your feet together", short: "Feet apart", read: feetApart, bad: (v) => v > 0.8 },
};
// The first problem that has lasted half a second, or null. `checks`: keys of FORM. `st`: one per session; it also
// keeps how many times each problem came up (st.times) for the session's record.
function formIssue(f, s, st, checks) {
  const t = f.t || 0, dt = st.ft == null ? 0 : clamp(t - st.ft, 0, 0.5); st.ft = t;
  const held = (st.held = st.held || {}), times = (st.times = st.times || {});
  let found = null;
  for (const k of checks) {
    const c = FORM[k], v = c && c.read(f, s, st);
    if (v == null || !c.bad(v)) { held[k] = 0; continue; }
    const was = held[k] || 0; held[k] = was + dt;
    if (was < 0.5 && held[k] >= 0.5) times[k] = (times[k] || 0) + 1;
    if (!found && held[k] >= 0.5) found = { key: k, say: c.say };
  }
  return found;
}

// ---- legs and feet
// Ankle: + = toes up (dorsiflexion), - = toes pointed down. Angle between the shin and the foot, minus a right angle.
// In the picture when side-on (best), else 3D.
function ankle(f, s) {
  const P = sideOn(f) ? flat(f) : f.world, kn = pick(s, L.KN_L), an = pick(s, L.AN_L), he = pick(s, L.HE_L), ft = pick(s, L.FT_L);
  if (!all(P, kn, an, he, ft)) return null;
  const shin = norm(sub(P[kn], P[an])), foot = norm(sub(P[ft], P[he]));
  if (!shin || !foot) return null;
  return 90 - Math.acos(clamp(dot(shin, foot), -1, 1)) * D;
}
// Heel lift: tilt of the heel -> toe line in the picture, + = heel above the toes. Side-on to the camera, which is
// level with the floor. Reads about 0 to 5 with the foot flat; games count the change, not the number itself.
function heelLift(f, s) {
  const P = flat(f), he = pick(s, L.HE_L), ft = pick(s, L.FT_L);
  if (!all(P, he, ft)) return null;
  const dx = Math.abs(P[ft].x - P[he].x), dy = P[ft].y - P[he].y;
  if (Math.hypot(dx, dy) < 0.01) return null; // foot pointing at the camera: no tilt to read
  return Math.atan2(dy, dx) * D;
}
// ---- hip and knee (Dec 2026, Spero Rehab's leg list). The pelvis' own directions, from the 3D estimate: `left` across
// the hips, `up` along the trunk, `fwd` out of the belly. They follow the body, so they don't depend on where the camera is.
function pelvis(W) {
  if (!W || !all(W, 11, 12, 23, 24)) return null;
  const left = norm(sub(W[23], W[24])), up0 = norm(sub(mid(W[11], W[12]), mid(W[23], W[24])));
  if (!left || !up0) return null;
  const up = norm(up0.map((x, i) => x - dot(up0, left) * left[i])); if (!up) return null;
  return { left, up, fwd: cross(left, up) };
}
// Where the thigh points, standing or sitting up: flexion (+ = forward, - = back past straight down, i.e. extension)
// and abduction (+ = out to that leg's side). Degrees from hanging straight down, 3D.
function thighDir(f, s) {
  const W = f.world, Q = pelvis(W), hp = pick(s, L.HIP_L), kn = pick(s, L.KN_L);
  if (!Q || !all(W, hp, kn)) return null;
  const a = sub(W[kn], W[hp]), down = Q.up.map((x) => -x), out = Q.left.map((x) => (s === "l" ? x : -x));
  return { flex: Math.atan2(dot(a, Q.fwd), dot(a, down)) * D, abd: Math.atan2(dot(a, out), dot(a, down)) * D };
}
const hipSwing = (f, s) => { const d = thighDir(f, s); return d && d.flex; };
const hipOut = (f, s) => { const d = thighDir(f, s); return d && d.abd; };
// Knee bend: 0 = straight. In the picture when side-on (the knee bends across the camera's view), else 3D.
function knee(f, s, plane) { const A = plane === "2d" ? f.angles2d : f.angles; return A ? A[`knee_${s}_flex`] : null; }
// Hip bend in the picture, without a sign: 0 = trunk and thigh in line (standing, or lying flat), 90 = sitting.
// Measured from the body's centre line, as for the shoulder: the shoulder-to-hip line on one side leans in by about 10.
function hipBend(f, s) {
  const P = flat(f), hp = pick(s, L.HIP_L), kn = pick(s, L.KN_L);
  if (!all(P, 11, 12, 23, 24, kn)) return null;
  const down = norm(sub(mid(P[23], P[24]), mid(P[11], P[12]))), th = norm(sub(P[kn], P[hp]));
  return down && th ? Math.acos(clamp(dot(down, th), -1, 1)) * D : null;
}
// Lying on one side: how far the pelvis has rolled from where it started, in degrees. The line from the bottom hip to
// the top one points at the ceiling at the start; rolling back (or forward) turns it. The usual way a clamshell or a
// side-lying leg lift gets easier without the hip doing the work.
function pelvisRoll(f, st) {
  const W = f.world; if (!W || !all(W, 23, 24)) return null;
  const v = norm(sub(W[23], W[24])); if (!v) return null;
  const q = (st.prq = st.prq || []);
  if (q.length < 12) { q.push(v); const m = [0, 1, 2].map((i) => q.reduce((a, x) => a + x[i], 0) / q.length); st.pr0 = norm(m); return 0; }
  return st.pr0 ? Math.acos(clamp(dot(v, st.pr0), -1, 1)) * D : null;
}
// Feet apart, as a share of the distance between the hips (3D): a clamshell keeps the feet together.
function feetApart(f) {
  const W = f.world; if (!W || !all(W, 23, 24, 27, 28)) return null;
  const hw = norm3(sub(W[23], W[24])); if (!(hw > 0.05)) return null;
  return norm3(sub(W[27], W[28])) / hw;
}

// Foot turned out (+) or in (-): the foot's horizontal direction from straight ahead, 3D. Coarse.
function footOut(f, s) { return outward(f, s, pick(s, L.HE_L), pick(s, L.FT_L)); }
// Lying on the back with knees bent, knees rolled to one side: angle between the trunk line and the line from the
// hips to the knees, in the picture. + = toward the right of the (mirrored) screen.
function kneeRoll(f) {
  const P = flat(f); if (!all(P, 23, 24, 25, 26)) return null;
  const h = mid(P[23], P[24]), k = mid(P[25], P[26]);
  const ref = all(P, 11, 12) ? Math.atan2(h.x - mid(P[11], P[12]).x, h.y - mid(P[11], P[12]).y) : 0;
  return -wrap((Math.atan2(k.x - h.x, k.y - h.y) - ref) * D);
}

// ---- speed: a moving point's speed in metres a second, for the "quick movement" games (shake, tap, throw).
// Not a pure function: keep one per session. Returns a reading in the units the games expect (about m/s² in
// strength: 1 to 3 for a brisk movement).
function speedMeter(scale = 3) {
  let last = null, v = 0;
  return (f, i, t) => {
    const W = f && f.world; if (!W || !ok(W, i)) { last = null; return 0; }
    const p = W[i];
    if (last && t > last.t) {
      const dt = t - last.t;
      if (dt < 0.4) { const sp = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) / dt; v = v * 0.4 + sp * 0.6; }
    }
    last = { x: p.x, y: p.y, z: p.z, t };
    return v * scale;
  };
}

// ---- counting repetitions of an up-and-down movement (ankle pumps, heel raises). Not a pure function: keep one per
// session. Feed it each reading; it returns how many full swings there have been: up by at least `size`, then back
// down by at least `size`. Counted from the movement itself, so it doesn't matter where the patient's zero sits.
// Each reading is first taken as the middle of the last three (Dec 30 2026), so one wild reading, a foot or a hand
// the tracker misplaces for a frame, can't make a swing on its own.
function swingCounter(size) {
  let n = 0, up = false, lo = null, hi = null;
  const q = [];
  return (v0) => {
    if (v0 == null) return n;
    q.push(v0); if (q.length > 3) q.shift();
    const v = q.slice().sort((a, b) => a - b)[q.length >> 1];
    if (lo == null) { lo = hi = v; return n; }
    if (!up) { lo = Math.min(lo, v); if (v >= lo + size) { up = true; hi = v; } }
    else { hi = Math.max(hi, v); if (v <= hi - size) { up = false; lo = v; n++; } }
    return n;
  };
}

const CamMeasure = { sideOn, elevation, elbow, hand, mouthAt, handToMouth, armSwing, forearmOut, forearmTurn, pushReach, fistsApart, punchReach, armOut, wristFlex, wristDev, forearmRot, wheel, trunkForward, trunkSide, trunkTurn, weightShift, headTurn, headPitch, headTilt, shoulderRise, shrugOf, armPlane, formIssue, FORM, pelvis, thighDir, hipSwing, hipOut, knee, hipBend, pelvisRoll, feetApart, ankle, heelLift, footOut, kneeRoll, speedMeter, swingCounter, pick, ok, MIN_VIS };
if (typeof module === "object" && module.exports) module.exports = CamMeasure;
else (root.RC = root.RC || {}).CamMeasure = CamMeasure;
})(typeof window !== "undefined" ? window : globalThis);
