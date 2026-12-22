// 3D scenes for the grasp and pinch exercises (js/games/hand4.js): Grip & Release, Fingertip Pinch, Key Pinch and
// Tripod Pinch. One smooth, jointed hand (makeHand) that opens and closes exactly as far as the patient's own hand does,
// with something to do for each grip: squeeze a lemon, pick blueberries, turn a key, pick up pencils.
//
// The hand is built as a right hand and mirrored for the left. Each pose lists the joints in degrees: f = the index to
// little fingers, each [knuckle, sideways, middle joint, end joint]; t = the thumb [forward, turn, sideways, knuckle, end
// joint]. OPEN and the closed poses below were fitted so the right fingertips really meet.
(() => {
"use strict";
const RC = window.RC;
const P3 = RC.Play3D;
if (!P3) return;
const { clamp, lerp } = RC, PI = Math.PI, DEG = PI / 180;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

const POSES = {
  open: { f: [[8, 8, 10, 6], [4, 1, 10, 6], [6, -5, 10, 6], [10, -12, 12, 8]], t: [10, 0, -52, 5, 5] },
  fist: { f: [[62, 2, 78, 42], [64, 0, 80, 44], [66, -2, 82, 44], [68, -4, 80, 42]], t: [58, 30, -30, 24, 28] },
  tip: { f: [[42, -6, 44, 33], [58, 0, 70, 38], [64, -3, 76, 40], [66, -6, 76, 40]], t: [10, -20, -17, 25, -5] },
  tipOpen: { f: [[8, 4, 16, 10], [50, 0, 60, 34], [58, -3, 68, 36], [62, -6, 70, 36]], t: [16, -10, -56, 4, 0] },
  tripod: { f: [[60, 12, 47, 24], [62, -10, 51, 29], [62, -3, 74, 40], [64, -6, 76, 40]], t: [20, 8, 9, 7, 37] },
  tripodOpen: { f: [[24, 9, 22, 12], [20, -4, 22, 12], [50, -5, 62, 34], [56, -8, 66, 36]], t: [18, 2, -46, 6, 10] },
  key: { f: [[46, 0, 74, 36], [54, 0, 82, 42], [60, -2, 84, 42], [64, -4, 82, 42]], t: [12, -22, -14, 2, 2] },
  keyOpen: { f: [[46, 0, 74, 36], [54, 0, 82, 42], [60, -2, 84, 42], [64, -4, 82, 42]], t: [8, -10, -58, 2, 2] },
};
// base x and y, length scale and thickness of each finger
const FINGERS = [[0.3, 0.98, 0.98, 0.118], [0.1, 1.03, 1.08, 0.122], [-0.1, 0.99, 1.0, 0.116], [-0.28, 0.9, 0.8, 0.1]];

function makeHand(K, THREE, parent, left) {
  const root = K.group(parent), skin = K.S(0xe9b48f, { roughness: 0.62 }), nail = K.S(0xf8d8c8, { roughness: 0.35 }), cuff = K.S(0x2f8f86, { roughness: 0.8 });
  if (left) root.scale.x = -1;
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 8, 18);
  // palm: a soft slab, the ball of the thumb and the wrist
  const palm = K.part(root, new THREE.CapsuleGeometry(0.29, 0.42, 10, 24), skin, [0, 0.56, 0], null, [1.36, 1, 0.56]); palm.castShadow = true;
  K.part(root, new THREE.CapsuleGeometry(0.15, 0.3, 8, 18), skin, [0, 0.93, 0], [0, 0, PI / 2], [1, 1.35, 0.98]);
  K.part(root, K.sph(0.22, 20, 16), skin, [0.2, 0.36, 0.1], null, [0.95, 1.35, 0.8]);
  K.part(root, K.sph(0.18, 18, 14), skin, [-0.22, 0.42, 0.06], null, [0.8, 1.6, 0.75]);
  K.part(root, K.cyl(0.2, 0.22, 0.5, 24), skin, [0, 0.02, 0], null, [1.1, 1, 0.82]);
  K.part(root, K.cyl(0.29, 0.31, 0.55, 28), cuff, [0, -0.42, 0], null, [1.05, 1, 0.9]);
  K.part(root, K.tor(0.29, 0.045, 10, 30), cuff, [0, -0.15, 0], [PI / 2, 0, 0], [1.05, 0.9, 1]);
  const chain = (g, lens, r) => { // bones along +y, each joint a group; returns the joints and the tip
    const js = []; let p = g;
    lens.forEach((l, i) => {
      const j = i ? K.group(p, [0, lens[i - 1], 0]) : g, rr = r * (1 - i * 0.07);
      K.part(j, cap(rr, l), skin, [0, l / 2, 0]); js.push(j); p = j;
      if (i === lens.length - 1) K.part(j, K.sph(1, 14, 10), nail, [0, l * 0.92, -rr * 0.72], null, [rr * 0.62, rr * 0.9, rr * 0.34], true);
    });
    const tip = K.group(p, [0, lens[lens.length - 1] + r * 0.35, r * 0.72]); // the pad of the fingertip
    return { js, tip };
  };
  const fingers = FINGERS.map(([x, y, s, r]) => { const g = K.group(root, [x, y, 0]); g.rotation.order = "ZXY"; return chain(g, [0.42 * s, 0.27 * s, 0.17 * s], r); });
  const tg = K.group(root, [0.25, 0.3, 0.08]); tg.rotation.order = "ZXY"; const thumb = chain(tg, [0.4, 0.3, 0.2], 0.135);
  const set = (p) => {
    fingers.forEach((f, i) => { const q = p.f[i]; f.js[0].rotation.set(q[0] * DEG, 0, -q[1] * DEG); f.js[1].rotation.x = q[2] * DEG; f.js[2].rotation.x = q[3] * DEG; });
    thumb.js[0].rotation.set(p.t[0] * DEG, p.t[1] * DEG, p.t[2] * DEG); thumb.js[1].rotation.x = p.t[3] * DEG; thumb.js[2].rotation.x = p.t[4] * DEG;
  };
  const mix = (a, b, u) => ({ f: a.f.map((q, i) => q.map((v, k) => lerp(v, b.f[i][k], u))), t: a.t.map((v, k) => lerp(v, b.t[k], u)) });
  return { root, set, mix, idx: fingers[0], thumb, fingers, tips: [thumb.tip, ...fingers.map((f) => f.tip)], pose: (a, b, u) => set(mix(POSES[a], POSES[b], clamp(u, 0, 1))) };
}

// A bright kitchen or desk: warm wall, window light, a wooden worktop at y = 0.
function room(K, THREE, wall, wood) {
  K.scene.background = new THREE.Color(wall);
  K.lights({ sky: 0xffffff, ground: 0xc8b49a, hemi: 1.35, sun: 0xfff2dc, sunI: 1.9, dir: [-0.45, 0.9, 0.75] });
  const c = K.sun.shadow.camera; c.left = c.bottom = -4; c.right = c.top = 4; c.updateProjectionMatrix();
  K.part(null, K.box(16, 0.2, 5), new THREE.MeshStandardMaterial({ map: RC.Scene3D.woodTexture(wood), roughness: 0.6 }), [0, -0.1, 0.2]);
  K.part(null, K.box(16, 8, 0.1), K.S(wall, { roughness: 1, emissive: wall, emissiveIntensity: 0.28 }), [0, 3.4, -2.4]);
}
const glass = (K, THREE, o) => new THREE.MeshPhysicalMaterial(Object.assign({ color: 0xffffff, transparent: true, opacity: 0.26, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }, o));
// The camera sits so the scene is on the left of the stage; the game's meter and count go on the right.
// Turns a hand so its fingers point along `f` and its palm faces `p` (right hand; the left is its mirror image).
function aim(THREE, g, f, p, left) {
  const y = new THREE.Vector3(...f).normalize(), z = new THREE.Vector3(...p); z.addScaledVector(y, -z.dot(y)).normalize();
  if (left) { y.x *= -1; z.x *= -1; }
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
}
const LOOK = (cam, x, y, z) => { cam.position.set(x + 1.38, y + 0.35, z); cam.lookAt(x + 1.38, y, 0); };
const v3 = (THREE, a) => new THREE.Vector3(...a);

// Two mid points of the fingertips, for placing what is held.
function meet(THREE, hand, idx) { const p = new THREE.Vector3(), q = new THREE.Vector3(); return () => { p.set(0, 0, 0); idx.forEach((i) => p.add(hand.tips[i].getWorldPosition(q))); return p.divideScalar(idx.length); }; }

// ================================================================ Grip & Release: squeeze lemons into a jug
P3.add("grip", (K, THREE, cam, S) => {
  room(K, THREE, 0xdff0ea, "#c9985f");
  // window and a bowl of lemons at the back
  K.part(null, K.box(2.6, 2.0, 0.08), K.B(0xbfe6ff), [-2.6, 3.0, -2.34], null, null, true);
  for (const [w, h, x, y] of [[2.8, 0.1, 0, 1.02], [2.8, 0.1, 0, -1.02], [0.1, 2.1, 1.35, 0], [0.1, 2.1, -1.35, 0], [0.07, 2, 0, 0]]) K.part(null, K.box(w, h, 0.14), K.S(0xffffff), [-2.6 + x, 3.0 + y, -2.3]);
  const yellow = K.S(0xffd42e, { roughness: 0.5 }), leaf = K.S(0x5aa84a, { roughness: 0.6 });
  const lemonAt = (g, s) => { K.part(g, K.sph(0.36, 24, 18), yellow, null, null, [1.22 * s, s, s]); for (const e of [-1, 1]) K.part(g, K.sph(0.1, 12, 10), yellow, [e * 0.43 * s, 0, 0], null, [1.2 * s, s, s]); };
  const bowl = K.group(null, [-1.35, 0, -1.3]); K.part(bowl, K.lathe([[0.3, 0], [0.75, 0.25], [0.95, 0.6], [0.9, 0.6], [0.7, 0.3], [0.28, 0.06]], 32), K.S(0x4a90c8, { roughness: 0.35, side: THREE.DoubleSide }));
  [[-0.35, 0.55, 0.1], [0.35, 0.55, 0], [0, 0.8, -0.1], [0, 0.55, 0.4]].forEach(([x, y, z], i) => lemonAt(K.group(bowl, [x, y, z], [i, i * 2, 0.4 * i]), 0.85));
  // the jug
  const jug = K.group(null, [0, 0, 0]), H = 1.25;
  K.part(jug, new THREE.CylinderGeometry(0.62, 0.55, H, 40, 1, true), glass(K, THREE), [0, H / 2, 0], null, null, true);
  K.part(jug, K.tor(0.62, 0.025, 8, 40), glass(K, THREE, { opacity: 0.7 }), [0, H, 0], [PI / 2, 0, 0], null, true);
  K.part(jug, K.tor(0.3, 0.05, 10, 24, PI), glass(K, THREE, { opacity: 0.55 }), [-0.58, 0.65, 0], [0, 0, PI / 2], null, true);
  const juiceM = new THREE.MeshStandardMaterial({ color: 0xffdc3e, transparent: true, opacity: 0.9, roughness: 0.2, emissive: 0xffc800, emissiveIntensity: 0.18 }), juice = K.part(jug, new THREE.CylinderGeometry(0.585, 0.53, 1, 40).translate(0, 0.5, 0), juiceM, [0, 0.03, 0], null, null, true);
  // the hand comes in from the side, thumb up, with a lemon in it
  const left = S.side === "left", s = left ? -1 : 1, arm = K.group(null, [1.0 * s, 2.05, 0]), turn = K.group(arm, null, [0, -0.35 * s, (PI / 2) * s]), hand = makeHand(K, THREE, turn, left);
  const lemon = K.group(hand.root, [0.0, 0.92, 0.36], [0, 0, 0.1]); lemonAt(lemon, 0.86);
  const drops = Array.from({ length: 7 }, (_, i) => ({ m: K.part(null, K.sph(0.05, 10, 8), juiceM, null, null, [0.8, 1.3, 0.8], true), k: i / 7 }));
  let c = 0, fill = 0; const at = new THREE.Vector3();
  LOOK(cam, 0.05, 1.5, 6.5);
  return {
    fov: 38, fovTall: 60, gauge: "none",
    update(v, t, dt) {
      c = damp(c, v.c, 14, dt); hand.pose("open", "fist", c); const q = ease(c);
      lemon.scale.set(1 + q * 0.12, 1 + q * 0.1, 1 - q * 0.34); lemon.position.z = 0.4 - q * 0.05;
      arm.position.y = 2.05 + (K.calm ? 0 : Math.sin(t * 1.3) * 0.02);
      fill = damp(fill, (v.reps + (v.closed ? v.hold * 0.9 : 0)) / Math.max(1, v.goal), 5, dt); juice.scale.y = 0.02 + fill * H * 0.86; juice.visible = fill > 0.005;
      lemon.getWorldPosition(at); const run = v.closed ? 1 : 0;
      drops.forEach((d) => { d.k += dt * 1.6; if (d.k > 1) d.k %= 1; d.on = run ? true : d.on && d.k > 0.05; d.m.visible = !!d.on; d.m.position.set(Math.sin(d.k * 40) * 0.05 + at.x * 0.4, lerp(at.y - 0.3, 0.1 + fill * H * 0.86, d.k * d.k), at.z + 0.1 - d.k * 0.1); });
    },
    focus(p) { p.set(0, 1.2, 0.5); },
  };
});

// ================================================================ Fingertip Pinch: blueberries from the plate to the bowl
// The hand reaches down from above. A held pinch lifts the berry; counting it drops it in the bowl.
function picker(id, o) {
  P3.add(id, (K, THREE, cam, S) => {
    room(K, THREE, o.wall, o.wood);
    const left = S.side === "left", things = o.props(K, THREE, S);
    const arm = K.group(null, null, null, 0.82), tilt = K.group(arm); aim(THREE, tilt, o.fingers, o.palm, left);
    const hand = makeHand(K, THREE, tilt, left);
    const mid = meet(THREE, hand, o.tips), off = new THREE.Vector3();
    if (things.attach) things.attach({ hand, tilt, arm, mid, open: o.open, closed: o.closed });
    // where the tips meet when closed, so the hand can be placed by its fingertips
    hand.pose(o.open, o.closed, 1); arm.updateMatrixWorld(true); off.copy(mid());
    let c = 0, lift = 0, go = 0, item = things.next(0), flying = null, vy = 0;
    const HOME = things.home ? things.home().clone() : v3(THREE, o.home), DROP = v3(THREE, o.drop), pos = new THREE.Vector3(), tmp = new THREE.Vector3();
    LOOK(cam, 0.1, 1.3, 6.6);
    return {
      fov: 38, fovTall: 60, gauge: "none",
      update(v, t, dt) {
        c = damp(c, v.c, 14, dt); hand.pose(o.open, o.closed, c);
        // after a counted pinch the hand carries on to the bowl, lets go when the patient does, and comes back
        const carry = v.closed && v.hold >= 1; if (carry) go = Math.min(1, go + dt * 1.8); else if (!v.closed) { if (item && go > 0.05 && !flying) { flying = item; vy = 0; item = null; } go = damp(go, 0, 3.2, dt); }
        lift = damp(lift, v.closed ? 0.25 + 0.5 * v.hold : 0, 7, dt);
        const g = ease(go); pos.lerpVectors(HOME, DROP, g); pos.y += Math.max(lift * 0.7, 0) + Math.sin(g * PI) * 0.35 + (c < 0.5 ? 0.06 : 0);
        arm.position.copy(pos).sub(off); arm.updateMatrixWorld(true);
        if (flying) { vy -= 9 * dt; flying.position.y += vy * dt; tmp.copy(things.rest(v.reps - 1)); flying.position.x = damp(flying.position.x, tmp.x, 8, dt); flying.position.z = damp(flying.position.z, tmp.z, 8, dt); if (flying.position.y <= tmp.y) { things.land(flying, v.reps - 1, tmp); flying = null; } }
        if (!item && !flying && go < 0.15 && v.reps < v.goal) item = things.next(v.reps);
        if (item) { if (v.closed || go > 0.05) { item.position.copy(mid()); if (things.held) things.held(item, dt, arm); } else things.settle(item, HOME, dt); }
        if (things.tick) things.tick(t, v);
      },
      focus(p) { p.set(o.drop[0], 0.8, o.drop[2]); },
    };
  });
}
picker("tippinch", {
  wall: 0xe8e2f6, wood: "#d2a878", open: "tipOpen", closed: "tip", tips: [0, 1], fingers: [0.25, -1, 0.3], palm: [0.9, 0.2, 0.55], home: [-0.75, 0.19, 0.5], drop: [0.85, 0.95, 0.3],
  props(K, THREE) {
    const berryM = K.S(0x3f55b8, { roughness: 0.45 }), crownM = K.S(0x2a3a86, { roughness: 0.6 });
    const berry = () => { const g = K.group(null); K.part(g, K.sph(0.13, 18, 14), berryM); K.part(g, K.tor(0.045, 0.018, 6, 10), crownM, [0, 0.125, 0], [PI / 2, 0, 0], null, true); return g; };
    const plate = K.group(null, [-0.75, 0, 0.5]); K.part(plate, K.lathe([[0.05, 0.02], [0.62, 0.03], [0.85, 0.1], [0.83, 0.13], [0.6, 0.06], [0.05, 0.05]], 40), K.S(0xffffff, { roughness: 0.3, side: THREE.DoubleSide }));
    [[-0.45, 0.1], [-0.3, -0.35], [0.05, -0.5], [0.45, -0.25], [0.5, 0.15]].forEach(([x, z], i) => { const b = berry(); b.position.set(-0.75 + x, 0.19, 0.5 + z); b.rotation.set(i, i, 0); });
    K.part(null, K.lathe([[0.28, 0], [0.3, 0.05], [0.55, 0.2], [0.66, 0.55], [0.62, 0.55], [0.5, 0.23], [0.02, 0.1]], 40), K.S(0xf4867a, { roughness: 0.35, side: THREE.DoubleSide }), [0.95, 0, 0.2]);
    const rest = new THREE.Vector3();
    return {
      next() { const b = berry(); b.position.set(-0.75, 0.6, 0.5); b.scale.setScalar(0.01); return b; },
      settle(b, h, dt) { b.scale.setScalar(damp(b.scale.x, 1, 9, dt)); b.position.set(damp(b.position.x, h.x, 10, dt), damp(b.position.y, 0.19, 10, dt), damp(b.position.z, h.z, 10, dt)); },
      rest(i) { const a = i * 2.4, r = i < 6 ? 0.26 : 0.18; return rest.set(0.95 + Math.cos(a) * r, 0.3 + Math.floor(i / 6) * 0.15, 0.2 + Math.sin(a) * r); },
      land(b, i, p) { b.position.copy(p); b.scale.setScalar(1); },
    };
  },
});

// ================================================================ Tripod Pinch: pick up pencils and stand them in the pot
picker("tripod", {
  wall: 0xe2eefa, wood: "#cda06a", open: "tripodOpen", closed: "tripod", tips: [0, 1, 2], fingers: [0.35, -1, 0.35], palm: [0.85, 0.2, 0.6], home: [-0.75, 0.72, 0.5], drop: [0.95, 1.25, 0.2],
  props(K, THREE, S) {
    const left = S.side === "left";
    const COL = [0xe84a5a, 0xffb52e, 0x3fb86a, 0x3a86e8, 0x9a5ae0, 0xff7ab8, 0x2ab8c0, 0xf07a2a];
    // the point is at the bottom; held a little above it, like writing
    const pencil = (i) => {
      const g = K.group(null), b = K.group(g, [0, -0.42, 0]), m = K.S(COL[i % 8], { roughness: 0.4 });
      K.part(b, K.cyl(0.075, 0.075, 1.1, 6), m, [0, 0.76, 0]); K.part(b, K.cone(0.075, 0.2, 6), K.S(0xf0d2a4), [0, 0.11, 0], [PI, 0, 0]); K.part(b, K.cone(0.027, 0.07, 6), m, [0, 0.045, 0], [PI, 0, 0]);
      K.part(b, K.cyl(0.078, 0.078, 0.09, 12), K.S(0xc8ccd4, { metalness: 0.5, roughness: 0.3 }), [0, 1.35, 0]); K.part(b, K.cyl(0.074, 0.074, 0.1, 12), K.S(0xff9ab8), [0, 1.44, 0]); return g;
    };
    // a notebook and the stand the next pencil waits in
    K.part(null, K.box(1.9, 0.06, 1.5), K.S(0x3a6ac8, { roughness: 0.6 }), [-0.85, 0.03, 0.35], [0, 0.12, 0]); K.part(null, K.box(1.8, 0.05, 1.42), K.S(0xffffff, { roughness: 0.9 }), [-0.84, 0.07, 0.35], [0, 0.12, 0]);
    const stand = K.part(null, K.cyl(0.2, 0.25, 0.32, 28), K.S(0x4a5568, { roughness: 0.5 }), [-0.75, 0.1, 0.5]);
    const pot = K.group(null, [0.95, 0, 0.2]); K.part(pot, new THREE.CylinderGeometry(0.42, 0.38, 0.85, 36, 1, true), K.S(0xffffff, { roughness: 0.4, side: THREE.DoubleSide }), [0, 0.43, 0]); K.part(pot, K.cyl(0.38, 0.38, 0.04, 30), K.S(0xe8e8ee), [0, 0.03, 0]); K.part(pot, K.cyl(0.424, 0.412, 0.2, 36, 1), K.S(0x2f9e94, { roughness: 0.5 }), [0, 0.45, 0]);
    const rest = new THREE.Vector3(), lean = (g, i) => { const a = i * 2.4; g.rotation.set(Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16); };
    // The pencil waits in the stand at the angle the hand holds it, so the fingers close round it and it goes on at
    // that same angle: the shaft runs from the three fingertips back over the web between thumb and index finger,
    // the way a pencil lies in a writing grip. Set in attach(), once the hand is built.
    const UP = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(0, 1, 0), hold = new THREE.Quaternion(), grip = new THREE.Vector3(), home = new THREE.Vector3(), tmp = new THREE.Vector3();
    const web = (hand) => hand.thumb.js[1].getWorldPosition(tmp).clone().add(hand.fingers[0].js[0].getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    return {
      attach({ hand, tilt, arm, mid, open, closed }) {
        hand.pose(open, closed, 1); arm.updateMatrixWorld(true);
        // turn the hand so the shaft between its fingertips and its web leans back a little, toward the room
        const a = web(hand).sub(mid()).normalize(), want = new THREE.Vector3(left ? -0.35 : 0.35, 1, 0.2).normalize();
        tilt.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(a, want)); arm.updateMatrixWorld(true);
        along.copy(web(hand).sub(mid()).normalize()); hold.setFromUnitVectors(UP, along);
        grip.copy(mid()).sub(arm.position); // where the closed fingertips are, from the arm
        home.set(-0.75, 0.16, 0.5).addScaledVector(along, 0.42); // the grip point, 0.42 up the shaft from the point
        stand.position.set(-0.75, 0.16, 0.5);
        hand.pose(open, closed, 0); arm.updateMatrixWorld(true);
      },
      home: () => home,
      next(i) { const p = pencil(i); p.position.copy(home); p.quaternion.copy(hold); p.scale.setScalar(0.01); return p; },
      settle(p, h, dt) { p.scale.setScalar(damp(p.scale.x, 1, 9, dt)); p.quaternion.slerp(hold, 1 - Math.exp(-8 * dt)); p.position.set(damp(p.position.x, home.x, 10, dt), damp(p.position.y, home.y, 10, dt), damp(p.position.z, home.z, 10, dt)); },
      // held: it moves with the hand, the three tips on the shaft
      held(p, dt, arm) { p.position.copy(arm.position).add(grip); p.quaternion.slerp(hold, 1 - Math.exp(-12 * dt)); },
      rest(i) { const a = i * 2.4; return rest.set(0.95 + Math.cos(a) * 0.17, 0.52, 0.2 + Math.sin(a) * 0.17); },
      land(p, i, q) { p.position.copy(q); p.scale.setScalar(1); lean(p, i); },
    };
  },
});

// ================================================================ Key Pinch: turn the key, open the treasure chest
P3.add("keypinch", (K, THREE, cam, S) => {
  room(K, THREE, 0xf3e8da, "#a9744a");
  const wood = new THREE.MeshStandardMaterial({ map: RC.Scene3D.woodTexture("#9a6236"), roughness: 0.6 }), gold = K.S(0xf0bc44, { metalness: 0.55, roughness: 0.3 });
  const left = S.side === "left", s = left ? -1 : 1;
  // the chest stands at an angle, its lock toward the hand, so the thumb and the side of the finger can be seen closing
  const all = K.group(null, [left ? 0.15 : -0.35, 0, -0.1], [0, 0.95 * s, 0], 0.92), chest = K.group(all, [0, 0, -0.75]);
  K.part(chest, K.box(2.3, 1.15, 1.2), wood, [0, 0.58, 0]); for (const x of [-0.95, 0.95]) K.part(chest, K.box(0.14, 1.17, 1.24), gold, [x, 0.58, 0]);
  const lid = K.group(chest, [0, 1.15, -0.6]); K.part(lid, new THREE.CylinderGeometry(0.6, 0.6, 2.3, 36, 1, false, 0, PI), wood, [0, 0, 0.6], [0, 0, PI / 2]); for (const x of [-0.95, 0.95]) K.part(lid, new THREE.CylinderGeometry(0.62, 0.62, 0.14, 36, 1, false, 0, PI), gold, [x, 0, 0.6], [0, 0, PI / 2]);
  K.part(chest, K.box(0.62, 0.62, 0.08), gold, [0, 0.72, 0.62]); K.part(chest, K.cyl(0.09, 0.09, 0.1, 18), K.S(0x3a2a1a), [0, 0.72, 0.64], [PI / 2, 0, 0]);
  const gems = Array.from({ length: Math.min(24, S.reps || 8) }, (_, i) => K.part(chest, K.ico(0.13, 0), K.S([0xff5a7a, 0x4ab8ff, 0x6ae08a, 0xffd84a, 0xb07aff][i % 5], { roughness: 0.2, flatShading: true }), [-0.8 + (i % 8) * 0.23, 1.12 + Math.floor(i / 8) * 0.12, -0.2 + (i % 3) * 0.2], [i, i * 2, 0]));
  gems.forEach((g) => (g.visible = false));
  // the key in the lock, and the hand holding its bow between the thumb pad and the side of the index finger
  const key = K.group(all, [0, 0.72, 0]), D = 0.85;
  K.part(key, K.cyl(0.045, 0.045, D - 0.1, 14), gold, [0, 0, D / 2 - 0.05], [PI / 2, 0, 0]); K.part(key, K.tor(0.15, 0.045, 10, 26), gold, [0, 0, D + 0.08], [PI / 2, 0, 0]); K.part(key, K.cyl(0.13, 0.13, 0.03, 24), gold, [0, 0, D + 0.08]);
  const spin = K.group(all, [0, 0.72, 0]), tilt = K.group(spin, null, null, 0.86), hand = makeHand(K, THREE, tilt, left);
  aim(THREE, tilt, [0, 0.1, -1], [-1, 0, 0], left);
  // put the thumb's pad on the key's bow
  hand.pose("keyOpen", "key", 1); all.updateMatrixWorld(true);
  const pad = hand.tips[0].getWorldPosition(new THREE.Vector3()); spin.worldToLocal(pad); tilt.position.set(-pad.x, 0.06 - pad.y, D + 0.08 - pad.z);
  let c = 0, turn = 0, open = 0;
  LOOK(cam, 0.05, 1.2, 6.2);
  return {
    fov: 38, fovTall: 60, gauge: "none",
    update(v, t, dt) {
      c = damp(c, v.c, 14, dt); hand.pose("keyOpen", "key", c);
      turn = damp(turn, v.closed ? ease(v.hold) * 1.35 : 0, 9, dt); key.rotation.z = -turn * s; spin.rotation.z = -turn * s * 0.85;
      open = damp(open, v.pop > 0.05 ? 1 : 0, 6, dt); lid.rotation.x = -open * 0.9;
      gems.forEach((g, i) => { g.visible = i < v.reps; g.rotation.y += dt * 0.6; });
    },
    focus(p) { p.set(0, 1.3, 0); },
  };
});

RC.Hand3D = { POSES, makeHand };
})();
