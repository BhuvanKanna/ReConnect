// Which body part each exercise targets, for the provider's picker ("assign by body part") and the tags
// next to exercise names. Exercises in the brain sections and the therapy sessions take their section.
// A new movement exercise needs an entry here (the smoke test checks).
(() => {
"use strict";
const RC = window.RC;
const PARTS = [
  ["shoulder", "Shoulder"], ["elbow", "Elbow"], ["forearm", "Forearm"], ["wrist", "Wrist"], ["hand", "Hand & fingers"],
  ["neck", "Neck"], ["trunk", "Trunk & core"], ["hip", "Hip"], ["knee", "Knee"], ["ankle", "Ankle & foot"],
  ["balance", "Standing & balance"], ["therapy", "Therapy sessions"],
  ["scanning", "Visual scanning"], ["attention", "Attention"], ["memory", "Memory"], ["reasoning", "Reasoning"], ["language", "Language"],
];
const BY_SECTION = { sessions: "therapy", scanning: "scanning", attention: "attention", memory: "memory", reasoning: "reasoning", language: "language", hand: "hand" };
const IDS = {
  shoulder: "lift sideraise reach trace gate paint moon stir pendulum fruit quickreach reachturn drawsword bowling spotlight tennis airplane scaption shrugs bladesqueeze scappunch",
  elbow: "cupmouth push pressdown",
  forearm: "pour lock key wheel water jar fill soup sail",
  wrist: "maze wristbend wiper steady drawbridge wristcircle scoophold",
  neck: "neckturn nod gaze eartilt",
  trunk: "lean twist floor sidereach rock trunkcircle leanhold crossreach sidebendhold kneerolls chestup",
  hip: "march kneeout bridge kneelift sidelegs clamshell slr hip3way",
  knee: "kneeext penalty cycling heelslide kneecurl",
  ankle: "heelraise anklepump foottilt ankletrace toetap anklecircles anklerock gaspedal",
  balance: "sit2stand balance standshift minisquat slalom",
};
const PART_OF = {};
for (const [part, ids] of Object.entries(IDS)) for (const id of ids.split(" ")) PART_OF[id] = part;
const LABEL = Object.fromEntries(PARTS);

// [key, label] of the body part an exercise targets, or null for an exercise with no entry.
function partOf(id) {
  const d = RC.exercise(id);
  const key = PART_OF[id] || (d && BY_SECTION[d.section]);
  return key ? [key, LABEL[key]] : null;
}
// The medical name (the exercise's movement), and its short form for small chips.
const medName = (d) => (d && (d.movement || d.name)) || "";
const medShort = (d) => medName(d).split(" · ")[0];
const partTag = (id) => { const p = partOf(id); return p ? `<span class="part-tag" data-part="${p[0]}">${RC.esc(p[1])}</span>` : ""; };

Object.assign(RC, { PARTS, partOf, medName, medShort, partTag });
})();
