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
// Tripod pinch: thumb tip to both the index and middle fingertips (the larger of the two gaps, so both must close).
function tripodGap(W) { const a = gap(W, 4, 8), b = gap(W, 4, 12); return a == null || b == null ? null : Math.max(a, b); }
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

const HandMeasure = { palm, openness, gap, tipGap, keyGap, tripodGap, read, axes, thumbRot, pick, sizeInPicture, gripCounter };
if (typeof module === "object" && module.exports) module.exports = HandMeasure;
else (root.RC = root.RC || {}).HandMeasure = HandMeasure;
})(typeof window !== "undefined" ? window : globalThis);
