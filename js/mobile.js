// The site on a phone or tablet by itself (Dec 2026). Loaded last; does nothing on a computer (RC.device.touch false).
// - The exercise screen fills the phone: the page header hides while playing and the stage takes the height that
//   the play header leaves (CSS reads --ph, the play header's height, set here).
// - The screen stays on while an exercise screen is open (Screen Wake Lock), since the patient stands back from
//   the phone and doesn't touch it during camera exercises.
// - The camera window takes the shape of the phone's picture (tall when the phone is upright), and while the
//   camera can't see the patient yet it grows so they can see where to stand ("finding"), then shrinks.
// - A touch or thinking game on a phone turned on its side asks for the phone to be turned upright.
(() => {
"use strict";
const RC = window.RC, { $, Game } = RC, dev = RC.device || {};
if (!dev.touch) return;

const body = document.body, play = $("vPlay"), stageWrap = $("stageWrap"), head = play.querySelector(".playhead");
const pip = $("camPip"), vid = $("cpVid");

// ---- body classes the phone CSS follows: playing (the exercise screen is open), briefing (its setup sheet shows)
function mark() {
  const on = !play.hidden;
  body.classList.toggle("playing", on);
  body.classList.toggle("briefing", on && stageWrap.classList.contains("briefing"));
  if (on && !stageWrap.classList.contains("briefing") && window.scrollY) window.scrollTo(0, 0);
  wake(on);
}
new MutationObserver(mark).observe(play, { attributes: true, attributeFilter: ["hidden"] });
new MutationObserver(mark).observe(stageWrap, { attributes: true, attributeFilter: ["class"] });
new ResizeObserver(() => play.style.setProperty("--ph", Math.ceil(head.getBoundingClientRect().height) + "px")).observe(head);

// ---- keep the screen on during exercises
let lock = null, want = false;
async function wake(on) {
  want = on;
  try {
    if (on && !lock && "wakeLock" in navigator && document.visibilityState === "visible") {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
      if (!want) { lock.release(); lock = null; }
    } else if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch (_) { lock = null; } // not allowed (battery saver, an older browser): the screen may dim as usual
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && want) wake(true); });

// ---- the camera window: the picture's own shape, big while it looks for the patient
function shape() { if (vid.videoWidth && vid.videoHeight) pip.style.aspectRatio = `${vid.videoWidth} / ${vid.videoHeight}`; }
vid.addEventListener("loadedmetadata", shape);
vid.addEventListener("resize", shape);
setInterval(() => {
  const finding = !pip.hidden && Game.state === "play" && !!Game.camLost;
  pip.classList.toggle("finding", finding);
}, 300);

// ---- touch and thinking games on a phone on its side: the stage is too short for them, so ask for the phone to
// be turned upright and hold the game (its clock stops) until it is. Camera exercises play either way.
const turn = document.createElement("div");
turn.className = "turnhint"; turn.hidden = true; turn.setAttribute("role", "status");
turn.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="15" y="6" width="18" height="32" rx="4"/><path d="M36 30a14 14 0 0 1-14 12M22 42l4-4M22 42l4 4"/></svg><b>Turn your phone upright</b><span>This exercise needs the taller screen.</span>';
stageWrap.appendChild(turn);
function checkTurn() {
  const d = Game.current && Game.current.def, r = stageWrap.getBoundingClientRect();
  const need = !!(dev.phone && d && !d.camera && !play.hidden && !stageWrap.classList.contains("briefing") && Game.state === "play" && r.width > r.height && r.height < 360);
  turn.hidden = !need; Game.held = need;
}
new ResizeObserver(checkTurn).observe(stageWrap);
setInterval(checkTurn, 300);

mark();
})();
