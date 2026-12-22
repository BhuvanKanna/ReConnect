// Arm & shoulder, part 4: shoulder-blade and shoulder exercises a neuro occupational therapist uses after a stroke.
// Scaption is played with the camera like Side Raise (js/cammoves.js). Shrugs, shoulder-blade squeezes (elbows pulled
// back) and reach punches are counted by the camera, with Done as a backup; a gauge shows the movement as it happens.
(() => {
"use strict";
const RC = window.RC;
const { Reach, Guided, defineArt } = RC.kit;
const in3D = (G, id) => (RC.Play3D ? RC.Play3D.wrap(G, id) : G);
const REPS = { params: { reps: [10, 15, 20], level: [1, 2, 3], durationS: null }, defaults: { reps: 10, level: 1, durationS: null } };
const CAM_CUE = "The camera counts each one. You can also press Done.";

// Scaption: the arm rises in the scapular plane, about halfway between straight ahead and straight out to the
// side, thumb up. The camera measures the shoulder raise in any direction, the same way as for Side Raise.
function Scaption(S) {
  return Reach(S, {
    signal: (a) => Math.abs(a.roll), target: (S) => S.amp, rest: (S) => S.amp * 0.35, hold: 1, label: "Arm raise",
    title: "Lift your arm up, thumb pointing up", restTitle: "Arm down by your side",
    draw: RC.moves.scene.rise("👍", "Raise line"),
  });
}


[
  { id: "scaption", name: "Thumbs-Up Raise", movement: "Shoulder scaption · scapular plane", control: "tilt", pose: "handleHang",
    mount: "Let your arm hang straight down at your side, thumb pointing forward. Keep your elbow straight.",
    desc: "Lift your arm up at an angle, halfway between the front and the side, with your thumb up. Hold, then lower.",
    source: "Scapular-plane elevation (scaption), a standard shoulder exercise in stroke and shoulder rehab.",
    make: (S) => in3D(Scaption(S), "scaption") },
  Object.assign({ id: "shrugs", name: "Shoulder Shrugs", movement: "Scapular elevation and depression", control: "guided", pad: "done", mount: "",
    desc: "Lift both shoulders up toward your ears, hold, then push them down and relax.",
    source: "Shoulder shrugs (scapular elevation and depression) from post-stroke shoulder programs.",
    // counted by the camera (js/cammoves.js sends each one as a tap); Done still works
    make: (S) => Guided(S, { steps: ["Shoulders up to your ears", "Hold for two", "Push them down"], accel: true, meter: "Shoulders up", cue: S.camera ? CAM_CUE : null }) }, REPS),
  Object.assign({ id: "bladesqueeze", name: "Shoulder Blade Squeeze", movement: "Scapular retraction", control: "guided", pad: "done", mount: "",
    desc: "With your elbows bent at your sides, pull them back and squeeze your shoulder blades together. Hold, then relax.",
    source: "Scapular retraction (shoulder blade squeezes) from post-stroke shoulder programs.",
    make: (S) => Guided(S, { steps: ["Pull your elbows back and squeeze", "Hold for five", "Relax"], accel: true, meter: "Elbows back", cue: S.camera ? CAM_CUE : null }) }, REPS),
  Object.assign({ id: "scappunch", name: "Reach Punches", movement: "Scapular protraction · serratus anterior", control: "guided", pad: "done", mount: "",
    desc: "Hold your arm straight out in front. Push your fist a little further forward from your shoulder blade, then let it come back.",
    source: "Serratus anterior punches (scapular protraction) from post-stroke shoulder programs.",
    make: (S) => Guided(S, { steps: ["Arm straight out in front", "Push your fist forward", "Let it come back"], accel: true, meter: "Fist forward", cue: S.camera ? CAM_CUE : null }) }, REPS),
].forEach((d) => RC.register(Object.assign({ section: "arm" }, d)));

// Library icons (the setup sheet's "Move like this" pictures are in js/moveart.js).
const body = '<circle cx="60" cy="14" r="8" fill="var(--a-mute)" opacity=".35"/><rect x="46" y="26" width="28" height="30" rx="9" fill="var(--a-mute)" opacity=".35"/>';
defineArt("scaption", '<circle cx="48" cy="18" r="7" fill="var(--a-mute)" opacity=".35"/><rect x="40" y="27" width="16" height="30" rx="7" fill="var(--a-mute)" opacity=".35"/><path d="M56 31 L84 8" stroke="var(--a-hi)" stroke-width="7" stroke-linecap="round"/><path d="M56 31 L96 20" stroke="var(--a-hi)" stroke-width="2" stroke-dasharray="4 4"/><circle cx="86" cy="6" r="3" fill="var(--a-go)"/>');
defineArt("shrugs", body + '<path d="M40 28 V18 M80 28 V18" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/><path d="M36 22 L40 16 L44 22 M76 22 L80 16 L84 22" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/>');
defineArt("bladesqueeze", body + '<path d="M30 40 H44 M90 40 H76" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/><path d="M39 35 L45 40 L39 45 M81 35 L75 40 L81 45" fill="none" stroke="var(--a-hi)" stroke-width="3" stroke-linecap="round"/>');
defineArt("scappunch", '<circle cx="30" cy="18" r="7" fill="var(--a-mute)" opacity=".35"/><rect x="22" y="27" width="16" height="30" rx="7" fill="var(--a-mute)" opacity=".35"/><path d="M38 32 H78" stroke="var(--a-hi)" stroke-width="7" stroke-linecap="round"/><circle cx="84" cy="32" r="7" fill="var(--a-hi)"/><path d="M94 32 H104 M100 27 L105 32 L100 37" fill="none" stroke="var(--a-go)" stroke-width="2.5" stroke-linecap="round"/>');
})();
