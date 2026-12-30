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
// Tripod Pinch in the flat camera picture (Dec 26 2026, third try). The 3D estimate's depth wobbles by about a
// centimetre at the fingertips, more than the gaps being judged, so the three tip gaps are measured across the
// picture only and divided by the hand's size there (the larger of wrist to middle knuckle, and 1.3 x the width
// across the knuckles, so a hand tipped a little stays the same size). x is stretched by the picture's shape
// (`aspect`, width / height). Without picture points (the tests' synthetic hands) the 3D points' x and y are used,
// which is the same view: x across, y down, depth dropped.
function flat(hand, aspect) {
  const L = hand && hand.lm && hand.lm.length >= 21 ? hand.lm : hand && hand.world, k = hand && hand.lm ? aspect || 16 / 9 : 1;
  if (!L || !L[0] || !L[4] || !L[5] || !L[8] || !L[9] || !L[12] || !L[17]) return null;
  const d = (a, b) => Math.hypot((L[a].x - L[b].x) * k, L[a].y - L[b].y);
  const size = Math.max(d(0, 9), 1.3 * d(5, 17));
  if (!(size > 1e-4)) return null;
  const g = (a, b) => (d(a, b) / size) * 100;
  return { ti: g(4, 8), tm: g(4, 12), im: g(8, 12) };
}
function tripodFlat(hand, aspect) { const f = flat(hand, aspect); return f ? Math.max(f.ti, f.tm, f.im) : null; }
// The hand's 21 points in the flat picture, in hand sizes x 100 (see `flat`), with z = 0, so `gap`-style distances
// come out in the same units as the 3D ones. Fingertip Pinch and Key Pinch use these too (Dec 30 2026), for the same
// reason as Tripod Pinch: the tracker's depth at the fingertips wobbles by more than the gaps being judged.
function flatHand(hand, aspect) {
  const L = hand && hand.lm && hand.lm.length >= 21 ? hand.lm : hand && hand.world, k = hand && hand.lm ? aspect || 16 / 9 : 1;
  if (!L || L.length < 21 || L.some((p) => !p)) return null;
  const d = (a, b) => Math.hypot((L[a].x - L[b].x) * k, L[a].y - L[b].y);
  const size = Math.max(d(0, 9), 1.3 * d(5, 17));
  if (!(size > 1e-4)) return null;
  return L.map((p) => ({ x: (p.x * k / size) * 100, y: (p.y / size) * 100, z: 0 }));
}
// Gap between two points of a flat hand (already in hand sizes x 100), and the thumb tip's distance from a finger's side.
const fgap = (F, a, b) => d3(F[a], F[b]);
const fside = (F, k) => Math.min(toSegment(F[4], F[k], F[k + 1]), toSegment(F[4], F[k + 1], F[k + 2]));
function tipFlat(hand, aspect) { const F = flatHand(hand, aspect); return F ? fgap(F, 4, 8) : null; }
function keyFlat(hand, aspect) { const F = flatHand(hand, aspect); return F ? fside(F, 5) : null; }
const READ = { open: openness };
function read(kind, hand, aspect) {
  if (kind === "tripod") return tripodFlat(hand, aspect);
  if (kind === "tip") return tipFlat(hand, aspect);
  if (kind === "key") return keyFlat(hand, aspect);
  return hand && hand.world && READ[kind] ? READ[kind](hand.world) : null;
}

// Are the right fingers doing it? (Dec 2026: Tripod Pinch counted with only the thumb and middle finger.) The scores
// above are counted against the patient's own range, so a close made with the wrong fingers could still look closed
// once the range had been learned from it. This checks the fingers themselves, in palm lengths x 100 like `gap`. It
// answers { ok, why }: why names what is wrong, for the game to say. First guesses, for the therapists to tune:
// - TOUCH: a pinch's two fingertips count as touching within 40 (about 3.5 cm for an adult hand: the tracker's tip
//   points are at the ends of the fingers, so pads that touch still read 1 to 2 cm apart).
// - NEAR, SPREAD, IM: Tripod Pinch, in the flat picture (see `flat`), in hand sizes x 100. Both the index and the
//   middle tip are within NEAR = 50 of the thumb tip, the farther of the two is no more than SPREAD = 25 further away
//   than the nearer (so a finger left out of the pinch, even one resting close by, doesn't count), and the index and
//   middle tips are within IM = 45 of each other. History: Dec 25 the limits were 3D and tight (30, and the thumb
//   within 15 of equally near both); Dec 26 they were loosened and a bend rule added; both missed real pinches on a
//   webcam, because depth at the fingertips is the tracker's weakest reading.
// - SPLIT: Fingertip Pinch needs the middle tip at least 15 further from the thumb than the index tip is.
// - KEY_TOUCH: Key Pinch's thumb is on the side of the index finger within 25, nearer to it than to the index tip
//   (by 8) and nearer than to the middle finger's side.
// - CURL_SHARE: in a fist every finger bends at least half as far as the most bent one (a half fist is fine, one
//   finger left straight is not).
const FIT = { TOUCH: 40, NEAR: 50, SPREAD: 25, IM: 45, SPLIT: 15, KEY_TOUCH: 25, CURL_SHARE: 0.5 };
const FINGER = { 5: "index", 9: "middle", 13: "ring", 17: "little" };
// How bent a finger is: 0 straight, about 0.6 in a fist. The tip's distance from its knuckle against the finger's own
// length (its three bones), so long and short fingers read alike.
function curl(W, k) {
  if (!W[k] || !W[k + 1] || !W[k + 2] || !W[k + 3]) return null;
  const len = d3(W[k], W[k + 1]) + d3(W[k + 1], W[k + 2]) + d3(W[k + 2], W[k + 3]);
  return len > 1e-6 ? 1 - d3(W[k], W[k + 3]) / len : null;
}
// The thumb tip's distance from the side of a finger (knuckle to last joint), in palm lengths x 100.
function sideGap(W, k) { const p = palm(W); return p > 0.01 ? (Math.min(toSegment(W[4], W[k], W[k + 1]), toSegment(W[4], W[k + 1], W[k + 2])) / p) * 100 : null; }
const yes = { ok: true, why: null }, no = (why) => ({ ok: false, why });
function fingers(kind, W, hand, aspect) {
  const { TOUCH, NEAR, SPREAD, IM, SPLIT, KEY_TOUCH, CURL_SHARE } = FIT;
  if (kind === "tripod") { // thumb, index and middle tips all meet; ring and little can rest curled
    const f = flat(hand || { world: W }, aspect); if (!f) return null;
    const { ti, tm, im } = f, n = Math.min(ti, tm), far = Math.max(ti, tm), out = ti > tm ? "index" : "middle";
    const r = (ok, why) => ({ ok, why, d: { ti, tm, im } }); // d: the gaps, for the debug readout
    if (n > NEAR) return r(false, "apart");
    if (far > NEAR || far - n > SPREAD) return r(false, out);
    return im <= IM ? r(true, null) : r(false, "apart");
  }
  if (kind === "tip" || kind === "key") { // judged in the flat picture, like Tripod Pinch (see flatHand)
    const F = flatHand(hand || { world: W }, aspect); if (!F) return null;
    const ti = fgap(F, 4, 8);
    if (kind === "tip") { // thumb tip to index tip, and only the index
      const tm = fgap(F, 4, 12);
      if (ti > TOUCH && tm > TOUCH) return no("far");
      if (ti > TOUCH || tm < ti) return no("swap"); // the thumb is on the middle finger instead
      return tm - ti >= SPLIT ? yes : no("middle");
    }
    // thumb on the side of the index finger: not on its tip, not on the middle finger
    const k = fside(F, 5), mid = fside(F, 9);
    if (k > KEY_TOUCH) return no(ti <= TOUCH ? "tip" : mid <= KEY_TOUCH ? "middle" : "far");
    if (ti < k + 8) return no("tip");
    return mid > k ? yes : no("middle");
  }
  if (!W || palm(W) <= 0.01) return null;
  if (kind === "open") { // a fist: all four fingers bend
    const c = [5, 9, 13, 17].map((k) => curl(W, k));
    if (c.some((x) => x == null)) return null;
    const most = Math.max(...c), i = c.indexOf(Math.min(...c));
    return c[i] >= most * CURL_SHARE ? yes : no(FINGER[[5, 9, 13, 17][i]]);
  }
  return null;
}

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
// The same key turn read from the flat picture (Dec 30 2026): an upright hand turning about its own long axis shows
// a narrower knuckle line in the picture, while the palm's length (wrist to middle knuckle) stays the same. So the
// knuckle line's width against the palm's length, next to the widest it has been (`st.wide`, one per session, palm
// square to the camera), gives how far the hand has turned: acos(width / widest). The 3D yaw above leans on the
// tracker's depth, which wobbles enough at the knuckles to make a key look turned when it isn't.
function knuckleTurn(hand, aspect, st) {
  const L = hand && hand.lm && hand.lm.length >= 21 ? hand.lm : null, k = aspect || 16 / 9;
  if (!L || !L[0] || !L[5] || !L[9] || !L[17]) return null;
  const d = (a, b) => Math.hypot((L[a].x - L[b].x) * k, L[a].y - L[b].y), p = d(0, 9);
  if (!(p > 0.02)) return null;
  const r = d(5, 17) / p;
  st.wide = Math.max(r, st.wide || 0);
  return Math.acos(clamp(r / st.wide, 0, 1)) * DEG;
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
// - With `fit` (from `fingers`), the hand only closes when the right fingers are doing it. A close made with the wrong
//   fingers for half a second sets `miss` (what is wrong, for the game to say) and counts as `wrong` when the hand opens
//   again; a counted close that goes wrong for more than 0.6 s is dropped (shorter flickers are tracker noise).
function gripCounter(opts) {
  const minSpan = opts.minSpan || 20, hold = opts.hold || 0, closeAt = opts.closeAt || 0.35, openAt = opts.openAt || 0.65;
  const st = { count: 0, closed: false, held: 0, share: 1, ready: false, lo: null, hi: null, short: 0, best: 0, wrong: 0, miss: null };
  let off = 0, bad = 0, tried = false; // off: seconds closed with the wrong fingers this time; bad: seconds a counted close has gone wrong
  st.feed = (v, dt, fit) => {
    if (v == null) return st;
    const ok = !fit || fit.ok !== false;
    if (st.lo == null) { st.lo = st.hi = v; return st; }
    // the range eases in by 2% a second, but never below 1.25 x minSpan (Dec 30 2026): a hand resting open for half a
    // minute used to shrink the range until the game went back to "learning", and the next pinch didn't count
    const span0 = st.hi - st.lo, relax = span0 > minSpan * 1.25 ? Math.min(1, dt * 0.02) : 0;
    st.lo = Math.min(v, st.lo + span0 * relax); st.hi = Math.max(v, st.hi - span0 * relax);
    const span = st.hi - st.lo;
    st.ready = span >= minSpan;
    st.share = span > 0 ? Math.max(0, Math.min(1, (v - st.lo) / span)) : 1;
    if (!st.ready) { st.closed = false; st.held = 0; return st; }
    if (st.share > openAt) { // open again: this try is over
      if (st.closed) { st.held += dt; st.best = Math.max(st.best, st.held); if (st.held >= hold) st.count++; else st.short++; }
      else if (tried) st.wrong++;
      st.closed = false; st.held = 0; off = 0; bad = 0; tried = false; st.miss = null;
      return st;
    }
    if (!st.closed) {
      if (st.share < closeAt && ok) { st.closed = true; st.held = 0; bad = 0; off = 0; tried = false; st.miss = null; }
      else if (st.share < closeAt) { off += dt; if (off >= 0.5) { tried = true; st.miss = fit.why; } }
    } else {
      bad = ok ? 0 : bad + dt;
      if (bad > 0.6) { st.closed = false; st.held = 0; bad = 0; off = 0.5; tried = true; st.miss = fit.why; return st; }
      st.held += dt; st.best = Math.max(st.best, st.held);
    }
    return st;
  };
  return st;
}

const HandMeasure = { palm, openness, gap, tipGap, keyGap, tripodGap, flat, tripodFlat, flatHand, tipFlat, keyFlat, read, FIT, curl, sideGap, fingers, axes, thumbRot, thumbLean, knuckleRot, knuckleLean, knuckleYaw, knuckleTurn, pointing, wave, sideLock, pick, sizeInPicture, gripCounter };
if (typeof module === "object" && module.exports) module.exports = HandMeasure;
else (root.RC = root.RC || {}).HandMeasure = HandMeasure;
})(typeof window !== "undefined" ? window : globalThis);
