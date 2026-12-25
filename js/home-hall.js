// ReConnect home, "Walk-in" version: a curved hall hung with exercises, rendered with three.js.
// Scroll or drag walks the visitor round the ring; a click glides up to one exercise, and a second click
// opens it: the animated demo the app shows, the written steps, and a link that starts it in the app.
// The pictures on the walls are frames of the app's own "Watch how" animations (RC.moveDemo, js/movedemo.js),
// drawn to canvases here, so nothing on the walls is a stock image.
import * as THREE from "../vendor/three/three.module.min.js";

const RC = window.RC || {};
const D = RC.moveDemo, G = RC.GUIDES || {};
const $ = (id) => document.getElementById(id);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smallQ = matchMedia("(max-width: 819px), (orientation: portrait) and (max-width: 1100px), (orientation: landscape) and (max-height: 500px)");
const portraitQ = matchMedia("(orientation: portrait)");

const EX = [
  ["lift", "Lantern Lift", "Shoulder flexion · arm raise", "Arm and shoulder"],
  ["sideraise", "Side Raise", "Shoulder abduction", "Arm and shoulder"],
  ["cupmouth", "Cup to Mouth", "Elbow flexion · drinking", "Arm and shoulder"],
  ["gate", "Swing the Gate", "Shoulder rotation", "Arm and shoulder"],
  ["stir", "Stir the Pot", "Shoulder and elbow circles", "Arm and shoulder"],
  ["pour", "Pour the Tea", "Forearm rotation · slow control", "Wrist and forearm"],
  ["wristbend", "Wrist Bend", "Wrist flexion and extension", "Wrist and forearm"],
  ["key", "Turn the Key", "Forearm supination · turning", "Wrist and forearm"],
  ["grip", "Grip & Release", "Whole-hand grasp", "Hand and fingers"],
  ["tripod", "Tripod Pinch", "Thumb, index and middle tips", "Hand and fingers"],
  ["tap", "Finger Tap", "Finger speed · tapping", "Hand and fingers"],
  ["sit2stand", "Sit to Stand", "Standing up from a chair", "Trunk, legs and balance"],
  ["march", "Seated March", "Hip flexion · seated stepping", "Trunk, legs and balance"],
  ["heelraise", "Heel Raises", "Calf strength · ankle", "Trunk, legs and balance"],
  ["saccades", "Quick Looks", "Saccades · eye movements", "Visual scanning"],
  ["cancel", "Cancel It", "Finding targets on a page", "Visual scanning"],
  ["pairs", "Card Pairs", "Memory · matching", "Memory"],
  ["mirror", "Mirror Therapy", "Visual feedback · both arms", "Guided therapy sessions"],
].filter((e) => !D || D.has(e[0]));
const N = EX.length;

// ---------------------------------------------------------------- pictures
const PICW = 960, PICH = 688, MAT = 44;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function picture(id) {
  return new Promise((res) => {
    const c = document.createElement("canvas"); c.width = PICW + MAT * 2; c.height = PICH + MAT * 2;
    const g = c.getContext("2d"); g.fillStyle = "#fbfaf7"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#ffffff"; g.fillRect(MAT, MAT, PICW, PICH);
    if (!D) return res(c);
    const f = D.frame(id, D.totalOf(id) * 0.42, { camera: true, device: "laptop" });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 172" width="${PICW}" height="${PICH}">${f.svg}</svg>`;
    const img = new Image();
    img.onload = () => { g.drawImage(img, MAT, MAT, PICW, PICH); res(c); };
    img.onerror = () => res(c);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
function labelCanvas(e) {
  const c = document.createElement("canvas"); c.width = 760; c.height = 230;
  const g = c.getContext("2d"); g.fillStyle = "#1c1b19"; g.textBaseline = "alphabetic";
  g.font = '600 64px "Newsreader", Georgia, serif'; g.fillText(e[1], 8, 76);
  g.font = 'italic 400 42px "Newsreader", Georgia, serif'; g.globalAlpha = 0.72; g.fillText(e[2], 8, 140);
  g.font = '600 30px "Archivo W", "Arial Narrow", sans-serif'; g.globalAlpha = 0.55; g.fillText(e[3].toUpperCase(), 8, 202);
  return c;
}

// ---------------------------------------------------------------- the room
const R = 18, RIN = 12.2, H = 6.2, PW = 1.9 * (PICW + MAT * 2) / PICW, PH = PW * (PICH + MAT * 2) / (PICW + MAT * 2), PY = 1.95;
const OUT = 36, INN = 24, STEP = (Math.PI * 2) / OUT;
const canvas = $("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const BG = 0xe9e5de;
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 9, 44);
const camera = new THREE.PerspectiveCamera(56, 1, 0.05, 100);

function grad(stops, w = 4, h = 256, radial) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  const gr = radial ? g.createRadialGradient(w / 2, h / 2, radial[0], w / 2, h / 2, radial[1]) : g.createLinearGradient(0, 0, 0, h);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const outer = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 160, 1, true), new THREE.MeshBasicMaterial({ map: grad([[0, "#d9d3c9"], [0.18, "#ebe7e0"], [0.62, "#efebe5"], [0.86, "#e4dfd7"], [1, "#cfc8bc"]]), side: THREE.BackSide }));
outer.position.y = H / 2; scene.add(outer);
const inner = new THREE.Mesh(new THREE.CylinderGeometry(RIN, RIN, H, 120, 1, true), new THREE.MeshBasicMaterial({ map: grad([[0, "#d6d0c5"], [0.3, "#e8e3db"], [0.8, "#e3ddd4"], [1, "#cac2b5"]]) }));
inner.position.y = H / 2; scene.add(inner);
const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 160), new THREE.MeshBasicMaterial({ map: grad([[0, "#b9ae9d"], [0.55, "#cbc1b1"], [1, "#c2b7a6"]], 1024, 1024, [512 * RIN / R, 512]) }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const ceil = new THREE.Mesh(new THREE.CircleGeometry(R, 160), new THREE.MeshBasicMaterial({ color: 0xe4dfd7, side: THREE.BackSide }));
ceil.rotation.x = -Math.PI / 2; ceil.position.y = H; scene.add(ceil);

const shadowTex = grad([[0, "rgba(40,30,20,0.32)"], [0.3, "rgba(40,30,20,0.18)"], [1, "rgba(40,30,20,0)"]], 256, 256, [0, 128]);
const glowTex = grad([[0, "rgba(255,252,246,0.9)"], [0.5, "rgba(255,252,246,0.35)"], [1, "rgba(255,252,246,0)"]], 256, 256, [0, 128]);
const prints = []; // meshes that can be clicked
const picTex = new Array(N), labTex = new Array(N);
const frameMat = new THREE.MeshBasicMaterial({ color: 0x1c1b19 });

function hang(angle, radius, idx, outerWall) {
  const grp = new THREE.Group();
  grp.position.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
  if (outerWall) grp.lookAt(0, 0, 0); else grp.lookAt(grp.position.x * 2, 0, grp.position.z * 2);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(PW * 1.9, PH * 1.7), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: true }));
  glow.position.set(0, PY + PH * 0.12, 0.004); grp.add(glow);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(PW * 1.25, PH * 1.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  sh.position.set(0.05, PY - 0.07, 0.01); grp.add(sh);
  const fr = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.07, PH + 0.07, 0.06), frameMat);
  fr.position.set(0, PY, 0.045); grp.add(fr);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  pic.position.set(0, PY, 0.077); pic.userData = { idx, angle, outerWall }; grp.add(pic); prints.push(pic);
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15 * 230 / 760), new THREE.MeshBasicMaterial({ transparent: true, color: 0xffffff }));
  lab.position.set(-PW / 2 + 0.575, PY - PH / 2 - 0.36, 0.02); lab.userData.label = idx; grp.add(lab);
  scene.add(grp);
}
for (let s = 0; s < OUT; s++) hang(s * STEP, R - 0.02, s % N, true);
for (let k = 0; k < INN; k++) hang((k + 0.5) * (Math.PI * 2) / INN, RIN + 0.02, (k + Math.round(N / 2)) % N, false);

const picCanvases = new Array(N);
async function loadPictures() {
  try { await Promise.all([document.fonts.load('600 64px "Newsreader"'), document.fonts.load('italic 400 42px "Newsreader"'), document.fonts.load('600 30px "Archivo W"')]); } catch (e) {}
  const aniso = renderer.capabilities.getMaxAnisotropy();
  await Promise.all(EX.map(async (e, i) => {
    const c = await picture(e[0]); picCanvases[i] = c;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; picTex[i] = t;
    const l = new THREE.CanvasTexture(labelCanvas(e)); l.colorSpace = THREE.SRGBColorSpace; l.anisotropy = aniso; labTex[i] = l;
  }));
  scene.traverse((o) => {
    if (o.userData && o.userData.idx != null) { o.material.map = picTex[o.userData.idx]; o.material.needsUpdate = true; }
    if (o.userData && o.userData.label != null) { o.material.map = labTex[o.userData.label]; o.material.needsUpdate = true; }
  });
  buildCards();
  dirty = true;
}

// ---------------------------------------------------------------- camera poses
const small = () => smallQ.matches;
const portrait = () => small() && portraitQ.matches;
const D0 = () => (portrait() ? 0.14 + 0.9 * STEP : 0.14);
const walkPose = (th) => (portrait() ? { th, r: 15.4, yaw: -0.42, y: 1.9, pitch: -0.1 } : { th, r: 15.6, yaw: -0.3, y: 1.92, pitch: -0.12 });
function focusPose(m) {
  const { angle, outerWall } = m.userData, p = portrait();
  const off = p ? 5.2 : 4.26, dy = p ? 1.05 : 0.52;
  return { th: angle, r: outerWall ? R - off : RIN + off, yaw: outerWall ? Math.PI / 2 : -Math.PI / 2, y: PY - dy, pitch: 0 };
}
function place(p) {
  const tan = new THREE.Vector3(Math.sin(p.th), 0, -Math.cos(p.th)), nor = new THREE.Vector3(Math.cos(p.th), 0, Math.sin(p.th));
  camera.position.set(p.r * Math.cos(p.th), p.y, p.r * Math.sin(p.th));
  const dir = tan.multiplyScalar(Math.cos(p.yaw)).add(nor.multiplyScalar(Math.sin(p.yaw)));
  camera.lookAt(camera.position.x + dir.x, p.y + dir.y + p.pitch, camera.position.z + dir.z);
}

// state
let target = D0(), th = target + 0.16, pose = walkPose(th), focus = null, glide = null, dirty = true;
let intro = { t0: 0, from: { ...walkPose(th), r: walkPose(th).r - 0.35 } };
const near = (a, ref) => { while (a - ref > Math.PI) a -= Math.PI * 2; while (a - ref < -Math.PI) a += Math.PI * 2; return a; };
const e4 = (t) => 1 - Math.pow(1 - t, 4), e2 = (t) => 1 - Math.pow(1 - t, 2), e3 = (t) => 1 - Math.pow(1 - t, 3), expo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
function startGlide(to, after) {
  if (reduce) { pose = { ...to }; glide = null; after && after(); dirty = true; return; }
  glide = { from: { ...pose }, to, t0: performance.now(), after };
}
function focusOn(m) {
  const to = focusPose(m); to.th = near(to.th, pose.th);
  focus = m; setHint(true); startGlide(to);
}
function stepBack() {
  if (!focus) return;
  focus = null; setHint(false); pill.style.opacity = 0;
  th = pose.th; target = pose.th + D0();
  startGlide(walkPose(target), () => { th = target; });
}
const touch = matchMedia("(pointer: coarse)").matches;
function setHint(f) {
  $("h1").textContent = f ? (touch ? "Tap the picture to open it." : "Click the picture to open it.") : (touch ? "Swipe to walk the hall." : "Scroll or drag to walk the hall.");
  $("h2").textContent = f ? (touch ? "Tap the wall to step back." : "Press Esc or click away to step back.") : (touch ? "Tap a picture to look closer." : "Click a picture to look closer.");
}

// ---------------------------------------------------------------- input
const hall = $("hall"), pill = $("pill"), gui = document.querySelector(".gui");
let sheetOpen = null;
addEventListener("wheel", (e) => {
  if (sheetOpen) return;
  if (focus) { stepBack(); return; }
  const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  target -= d * 0.0016;
}, { passive: true });
let down = null;
hall.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, t: target, moved: false }; hall.setPointerCapture(e.pointerId); });
hall.addEventListener("pointermove", (e) => {
  if (down) {
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) > 6) { down.moved = true; hall.classList.add("drag"); if (focus) stepBack(); }
    if (down.moved && !focus) target = down.t + (Math.abs(dx) > Math.abs(dy) ? dx : dy) * (small() ? 0.0042 : 0.0022);
    return;
  }
  const m = pick(e); hall.classList.toggle("over", !!m);
  if (focus && m === focus && !small()) { pill.style.opacity = 1; pill.style.transform = `translate(${e.clientX - pill.offsetWidth / 2}px, ${e.clientY - pill.offsetHeight / 2}px)`; }
  else if (!small()) pill.style.opacity = 0;
});
hall.addEventListener("pointerup", (e) => {
  const was = down; down = null; hall.classList.remove("drag");
  if (!was || was.moved) return;
  const m = pick(e);
  if (!m) { stepBack(); return; }
  if (focus && m.userData.idx === focus.userData.idx && m === focus) openPage(m.userData.idx);
  else focusOn(m);
});
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(prints, false)[0];
  return hit && hit.distance < 30 ? hit.object : null;
}
function snap(d) {
  if (focus) stepBack();
  target = (Math.round((target - D0()) / STEP) - d) * STEP + D0();
}
$("next").onclick = () => snap(1);
$("prev").onclick = () => snap(-1);
addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (sheetOpen) closeSheet(); else stepBack(); return; }
  if (sheetOpen || /input|textarea/i.test(e.target.tagName)) return;
  if (e.target.closest && e.target.closest("button, a")) return;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); snap(1); }
  if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); snap(-1); }
});

// ---------------------------------------------------------------- sheets
const nav = document.querySelector(".nav");
let demo = null, lastFocus = null;
document.querySelectorAll(".sheet").forEach((s) => {
  const b = document.createElement("button"); b.type = "button"; b.className = "close"; b.setAttribute("aria-label", "Close"); b.textContent = "×";
  b.onclick = closeSheet; s.prepend(b);
});
function openSheet(id) {
  if (sheetOpen && sheetOpen.id !== id) sheetOpen.hidden = true;
  lastFocus = document.activeElement;
  const s = $(id); s.hidden = false; s.classList.remove("in"); void s.offsetWidth; s.classList.add("in"); s.scrollTop = 0;
  pill.style.opacity = 0;
  sheetOpen = s; gui.classList.add("off"); nav.classList.add("solid"); document.body.classList.add("sheet-open");
  document.querySelectorAll(".toggle button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === (id === "list" ? "list" : "hall"))));
  const h = s.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
function closeSheet() {
  if (!sheetOpen) return;
  if (demo) { demo.stop(); demo = null; }
  sheetOpen.hidden = true; sheetOpen = null; gui.classList.remove("off"); nav.classList.remove("solid"); document.body.classList.remove("sheet-open");
  document.querySelectorAll(".toggle button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === "hall")));
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  const o = e.target.closest("[data-open]"); if (o) { openSheet(o.dataset.open); return; }
  if (e.target.closest("[data-close]")) closeSheet();
  const v = e.target.closest("[data-view]");
  if (v) { if (v.dataset.view === "list") openSheet("list"); else closeSheet(); }
});
document.querySelector(".skip").addEventListener("click", (e) => { e.preventDefault(); openSheet("list"); });
function openPage(i) {
  const [id, name, move, group] = EX[i];
  $("pKind").textContent = group; $("pTitle").textContent = name; $("pMove").textContent = move;
  const g = G[id] || {};
  // guide steps are the app's own copy (trusted, written in this repo); <b> marks the key action
  $("pSteps").innerHTML = (g.steps || []).map((s) => `<li>${s}</li>`).join("");
  $("pTip").textContent = g.tip || "";
  $("pTry").href = `app.html#demo/${id}`;
  openSheet("page");
  if (D) demo = D.mount($("pDemo"), id, { device: "laptop" });
}
function buildCards() {
  $("cards").innerHTML = EX.map((e, i) => `<button type="button" class="card" data-i="${i}"><span class="pic" style="background-image:url(${picCanvases[i] ? picCanvases[i].toDataURL("image/jpeg", 0.82) : ""})"></span><b>${esc(e[1])}</b><i>${esc(e[2])}</i></button>`).join("");
  $("cards").onclick = (ev) => { const c = ev.target.closest(".card"); if (c) openPage(+c.dataset.i); };
}

// ---------------------------------------------------------------- loop
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w >= h ? 56 : 70; camera.updateProjectionMatrix();
  if (!focus && !glide) { pose = walkPose(th); }
  dirty = true;
}
addEventListener("resize", resize);
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now;
  if (intro) {
    if (!intro.t0) intro.t0 = now;
    const k = reduce ? 1 : Math.min(1, (now - intro.t0) / 1400), e = expo(k), to = walkPose(target);
    pose = { th: intro.from.th + (to.th - intro.from.th) * e, r: intro.from.r + (to.r - intro.from.r) * e, yaw: to.yaw, y: to.y, pitch: to.pitch };
    th = pose.th; if (k >= 1) { intro = null; th = target; }
    dirty = true;
  } else if (glide) {
    const k = Math.min(1, (now - glide.t0) / 950), f = glide.from, t = glide.to;
    pose = { th: f.th + (t.th - f.th) * e4(k), yaw: f.yaw + (t.yaw - f.yaw) * e2(k), r: f.r + (t.r - f.r) * e3(k), y: f.y + (t.y - f.y) * e3(k), pitch: f.pitch + (t.pitch - f.pitch) * e3(k) };
    if (k >= 1) { const a = glide.after; glide = null; a && a(); }
    dirty = true;
  } else if (!focus) {
    const prev = th;
    th = reduce ? target : th + (target - th) * (1 - Math.exp(-dt / 0.36));
    if (Math.abs(th - target) < 1e-5) th = target;
    if (th !== prev) { pose = walkPose(th); dirty = true; }
  }
  if (!dirty || sheetOpen) return;
  dirty = false;
  place(pose);
  renderer.render(scene, camera);
}
resize();
setHint(false);
loadPictures();
requestAnimationFrame(frame);

// entrance: the veil lifts and the caption lines rise
const veil = $("veil");
if (reduce) veil.style.opacity = 0;
else {
  veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
  [...document.querySelectorAll(".gui .m > *")].forEach((el, i) => el.animate([{ transform: "translateY(105%)" }, { transform: "translateY(0)" }], { duration: 1000, delay: 250 + i * 60, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" }));
}
