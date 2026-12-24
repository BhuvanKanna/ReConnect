// Hand measurements from MediaPipe Hand Landmarker (RC.HandMeasure). Pure math, shared by the browser and the Node
// tests (tests/handmeasure.test.js). No DOM, no MediaPipe.
//
// A hand is { lm, world }: 21 points each. lm in the picture (x, y from 0 to 1, not mirrored), world in metres
// (MediaPipe's 3D estimate around the hand's centre, same axes as the picture, z away from the camera).
//   0 wrist · thumb 1-4 · index 5-8 · middle 9-12 · ring 13-16 · little 17-20 (knuckle, middle joints, tip)
//
// Webcam finger angles are too rough to report as degrees (see docs/hand-tracking/accuracy.md), so these are
// relative scores, divided by the palm's length so distance from the camera doesn't matter, and only used to count
// repetitions against the patient's own range.
(function (root) {
"use strict";
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const TIPS = [8, 12, 16, 20];

// Palm length: wrist to the middle finger's knuckle. Steady whatever the fingers do.
function palm(W) { return W && W[0] && W[9] ? d3(W[0], W[9]) : 0; }
// How open the hand is: each fingertip's distance from the wrist, in palm lengths, averaged over the four
// fingers, x 100. About 190 with the fingers straight, about 90 to 110 in a fist.
function openness(W) {
  const p = palm(W); if (!(p > 0.01)) return null;
  let s = 0; for (const i of TIPS) s += d3(W[i], W[0]);
  return (s / TIPS.length / p) * 100;
}
// Gap between two points in palm lengths x 100 (0 = touching).
function gap(W, a, b) { const p = palm(W); return p > 0.01 ? (d3(W[a], W[b]) / p) * 100 : null; }
// Distance from point P to the segment AB.
function toSegment(P, A, B) {
  const ab = [B.x - A.x, B.y - A.y, (B.z || 0) - (A.z || 0)], ap = [P.x - A.x, P.y - A.y, (P.z || 0) - (A.z || 0)];
  const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const k = L > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L)) : 0;
  return Math.hypot(ap[0] - ab[0] * k, ap[1] - ab[1] * k, ap[2] - ab[2] * k);
}
// Tip pinch: thumb tip to index tip.
const tipGap = (W) => gap(W, 4, 8);
// Lateral (key) pinch: thumb tip to the side of the index finger, between its knuckle and its last joint.
function keyGap(W) { const p = palm(W); if (!(p > 0.01)) return null; return (Math.min(toSegment(W[4], W[5], W[6]), toSegment(W[4], W[6], W[7])) / p) * 100; }
// Tripod pinch: the largest gap between the thumb, index and middle fingertips, so all three have to meet at one point.
function tripodGap(W) { const a = gap(W, 4, 8), b = gap(W, 4, 12), c = gap(W, 8, 12); return a == null || b == null || c == null ? null : Math.max(a, b, c); }
const READ = { open: openness, tip: tipGap, key: keyGap, tripod: tripodGap };
function read(kind, hand) { return hand && hand.world && READ[kind] ? READ[kind](hand.world) : null; }

// The hand's directions in metres, for wrist angles: h = wrist -> middle knuckle, r = little knuckle -> index
// knuckle (toward the thumb side).
function axes(W) {
  if (!W || !W[0] || !W[5] || !W[9] || !W[17]) return null;
  const n = (v) => { const L = Math.hypot(v[0], v[1], v[2]); return L ? v.map((x) => x / L) : null; };
  const h = n([W[9].x - W[0].x, W[9].y - W[0].y, W[9].z - W[0].z]), r = n([W[5].x - W[17].x, W[5].y - W[17].y, W[5].z - W[17].z]);
  return h && r ? { h, r } : null;
}
// Forearm rotation from the thumb (thumbs-up start): + = turning the palm down (pronation), - = palm up
// (supination), 0 = thumb straight up. The thumb's direction (its knuckle to its tip) is turned around the hand's own
// axis (wrist to middle knuckle). Neither depends on how far the other fingers curl, so a fist, a loose fist or an
// open hand all read the same. `s` = the hand's side ("l" or "r"): the same turn reads the opposite way on the left.
// null when the hand points straight up or down (no "up" around it), or the thumb lies along the hand.
function thumbRot(W, s) {
  if (!W || !W[0] || !W[2] || !W[4] || !W[9]) return null;
  const n = (v) => { const L = Math.hypot(v[0], v[1], v[2]); return L > 1e-6 ? v.map((x) => x / L) : null; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const flat = (v, ax) => n(v.map((x, i) => x - dot(v, ax) * ax[i])); // v made square to the axis
  const fa = n([W[9].x - W[0].x, W[9].y - W[0].y, W[9].z - W[0].z]); if (!fa) return null;
  const up = [0, -1, 0];
  if (Math.abs(dot(up, fa)) > 0.94) return null; // hand pointing up or down
  const u = flat(up, fa), th = flat([W[4].x - W[2].x, W[4].y - W[2].y, W[4].z - W[2].z], fa);
  if (!u || !th) return null;
  return (s === "l" ? -1 : 1) * Math.atan2(dot(cross(th, u), fa), dot(th, u)) * 180 / Math.PI;
}
// Forearm rotation from the knuckles: the same turn as thumbRot, read from the line across the knuckles (little
// knuckle -> index knuckle, which points up in a thumbs-up fist) instead of the thumb. Therapists asked for this (Spero
// Rehab, Dec 2026): the tracker loses the thumb when it points down or tucks in, and many stroke patients can't hold
// it out, but the four knuckles stay in view in a fist, a loose fist or an open hand. Same signs as thumbRot.
function knuckleRot(W, s) {
  if (!W || !W[0] || !W[5] || !W[9] || !W[17]) return null;
  const n = (v) => { const L = Math.hypot(v[0], v[1], v[2]); return L > 1e-6 ? v.map((x) => x / L) : null; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const flat = (v, ax) => n(v.map((x, i) => x - dot(v, ax) * ax[i]));
  const fa = n([W[9].x - W[0].x, W[9].y - W[0].y, W[9].z - W[0].z]); if (!fa) return null;
  const up = [0, -1, 0];
  if (Math.abs(dot(up, fa)) > 0.94) return null;
  const u = flat(up, fa), kn = flat([W[5].x - W[17].x, W[5].y - W[17].y, W[5].z - W[17].z], fa);
  if (!u || !kn) return null;
  return (s === "l" ? -1 : 1) * Math.atan2(dot(cross(kn, u), fa), dot(kn, u)) * 180 / Math.PI;
}
// Which way the knuckle line points from above (degrees in the floor plane), for a hand held up: turning a key with
// the hand upright turns this line. Only its change is used (Key Pinch's turn), so where zero is doesn't matter.
function knuckleYaw(W) {
  if (!W || !W[5] || !W[17]) return null;
  const dx = W[5].x - W[17].x, dz = (W[5].z || 0) - (W[17].z || 0);
  return Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dz, dx) * 180 / Math.PI : null;
}
function knuckleLean(W, s) { const v = knuckleRot(W, s); return v == null ? null : s === "l" ? v : -v; }
// The same turn as thumbRot, as it looks to the patient instead of by its medical name: + = the thumb leaning toward the
// patient's right, on either hand. For games where something on the screen tips or steers the way the hand does.
function thumbLean(W, s) { const v = thumbRot(W, s); return v == null ? null : s === "l" ? v : -v; }

const DEG = 180 / Math.PI, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Hand pointing at the camera (wrist circles): how far the knuckles sit to the side of the wrist and above it, in
// degrees of wrist movement. x + = the patient's right, y + = up, which is also right and up on the mirrored screen.
// aim: 1 = pointing straight at the camera, 0 = side-on or straight up.
function pointing(W) {
  const q = axes(W); if (!q) return null;
  return { x: Math.asin(clamp(-q.h[0], -1, 1)) * DEG, y: Math.asin(clamp(-q.h[1], -1, 1)) * DEG, aim: -q.h[2] };
}
// Hand held up, palm to the camera, tipping side to side like a windscreen wiper: the lean of the wrist -> middle
// knuckle line in the picture, + = toward the patient's right. Leaning the whole forearm would tip the hand too, but it
// also carries the wrist sideways, so that much is taken off (`st`: one per session; a forearm is about 2.9 palms long).
// The wrist's own middle place follows slowly, so moving the chair doesn't matter for long.
function wave(hand, aspect, st, t) {
  const A = hand.lm, k = aspect || 16 / 9, dx = (A[9].x - A[0].x) * k, up = A[0].y - A[9].y, p = Math.hypot(dx, up);
  if (!(p > 0.02) || up < p * 0.3) return null; // too small, or the hand isn't up
  const x = A[0].x * k, dt = st.wt == null ? 0 : clamp(t - st.wt, 0, 0.5); st.wt = t;
  st.palm = Math.max(p, (st.palm || 0) * 0.995);
  st.wx = st.wx == null ? x : st.wx + (x - st.wx) * (1 - Math.exp(-dt / 4));
  const arm = Math.asin(clamp((x - st.wx) / (st.palm * 2.9), -0.7, 0.7)) * DEG;
  return -(Math.atan2(dx, up) * DEG - arm);
}
// Size of the hand in the picture (palm length, in picture heights), for picking the main hand.
function sizeInPicture(hand, aspect) { const L = hand.lm, k = aspect || 16 / 9; return Math.hypot((L[0].x - L[9].x) * k, L[0].y - L[9].y); }
// The hand to measure: the one nearest the body model's wrist for that side when there is one, else the biggest.
function pick(hands, wrist, aspect) {
  if (!hands || !hands.length) return null;
  if (wrist) {
    let best = null, bd = 0.12; // further than this from the body's wrist: it's the other hand
    for (const h of hands) { const d = Math.hypot(h.lm[0].x - wrist.x, h.lm[0].y - wrist.y); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  return hands.reduce((a, b) => (sizeInPicture(b, aspect) > sizeInPicture(a, aspect) ? b : a));
}

// Keeps hold of one hand: the side being trained ("l" or "r"), never whichever is bigger or nearer. The tracker names
// each hand "Left" or "Right" (the patient's own, in an unmirrored picture: checked on this version, see
// docs/hand-tracking/README.md), but a single name can be wrong, more so in a fist. So it follows one hand from reading
// to reading and lets the names vote: a hand is turned away once they keep saying it is the other one, and taken back
// if they change their mind. `lock.wrong` is true while the only hand in view is the other hand.
function sideLock(side) {
  const want = side === "l" ? "Left" : "Right", lock = { wrong: false };
  let at = null, vote = 0;
  const says = (h) => (!h.label ? 0 : h.label === want ? 1 : -1);
  lock.pick = (hands, aspect, t) => {
    if (at && t - at.t > 1) { at = null; vote = 0; }
    if (!hands || !hands.length) { lock.wrong = false; return null; }
    const dist = (h) => Math.hypot(h.lm[0].x - at.x, h.lm[0].y - at.y);
    let h = null;
    if (at) { h = hands.reduce((a, b) => (dist(b) < dist(a) ? b : a)); if (dist(h) > 0.25) h = null; }
    const right = hands.filter((x) => says(x) > 0);
    if ((!h || (says(h) < 0 && vote < 0.5)) && right.length) { h = pick(right, null, aspect); vote = Math.max(vote, 0.2); }
    if (!h) { h = pick(hands, null, aspect); vote = 0; }
    if (!at || t !== at.t) vote = clamp(vote + says(h) * 0.1, -1, 1);
    at = { x: h.lm[0].x, y: h.lm[0].y, t };
    lock.wrong = vote <= -0.6 || (lock.wrong && vote < 0);
    return lock.wrong ? null : h;
  };
  return lock;
}

// Counting grasps and pinches against the patient's own range (docs/hand-tracking/README.md). Feed it the score
// (openness or a gap: small = closed) and the seconds since the last reading. Not pure: keep one per session.
// - The range is the most open and most closed the hand has been, easing in slowly so one bad reading can't fix it.
// - It needs a range of at least minSpan before it counts anything (else jitter would count).
// - Closed below 35% of the range, open again above 65%: a hand trembling at one edge isn't counted twice.
// - A rep counts when the hand opens after staying closed for `hold` seconds. Shorter squeezes are reported as
//   `short` so the game can say "hold it longer".
function gripCounter(opts) {
  const minSpan = opts.minSpan || 20, hold = opts.hold || 0, closeAt = opts.closeAt || 0.35, openAt = opts.openAt || 0.65;
  const st = { count: 0, closed: false, held: 0, share: 1, ready: false, lo: null, hi: null, short: 0, best: 0 };
  st.feed = (v, dt) => {
    if (v == null) return st;
    if (st.lo == null) { st.lo = st.hi = v; return st; }
    const span0 = st.hi - st.lo, relax = Math.min(1, dt * 0.02); // the range eases in by 2% a second
    st.lo = Math.min(v, st.lo + span0 * relax); st.hi = Math.max(v, st.hi - span0 * relax);
    const span = st.hi - st.lo;
    st.ready = span >= minSpan;
    st.share = span > 0 ? Math.max(0, Math.min(1, (v - st.lo) / span)) : 1;
    if (!st.ready) { st.closed = false; st.held = 0; return st; }
    if (!st.closed && st.share < closeAt) { st.closed = true; st.held = 0; }
    else if (st.closed) {
      st.held += dt; st.best = Math.max(st.best, st.held);
      if (st.share > openAt) {
        st.closed = false;
        if (st.held >= hold) st.count++; else st.short++;
        st.held = 0;
      }
    }
    return st;
  };
  return st;
}

const HandMeasure = { palm, openness, gap, tipGap, keyGap, tripodGap, read, axes, thumbRot, thumbLean, knuckleRot, knuckleLean, knuckleYaw, pointing, wave, sideLock, pick, sizeInPicture, gripCounter };
if (typeof module === "object" && module.exports) module.exports = HandMeasure;
else (root.RC = root.RC || {}).HandMeasure = HandMeasure;
})(typeof window !== "undefined" ? window : globalThis);
