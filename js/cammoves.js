// Every motion exercise that isn't a hip or knee exercise (those are in js/camlegs.js), played with the camera only.
// One table: what the camera measures for each signal the game listens to, the size of the movement at each level,
// and where to put the camera. js/camtrack.js reads it; each entry's exercise gets `camera: true`.
//
//   axes   game signal -> measurement (see MEASURE in js/camtrack.js and the maths in js/cammeasure.js):
//            elev     shoulder raise, 0 = arm hanging, 90 = level with the shoulder, 180 = straight up
//            press    elbow straightening from the hand at the shoulder (0) to a straight arm (about 140); sent negative
//            handX/Y  where the hand is, as a share of arm length x 60 (so 30 = half an arm's reach)
//            cup      hand from its resting place (0) to the mouth (100), the mouth found from the eyes and nose
//            push     hand in front of the shoulder, share of the arm's length x 100 (straight arm = 100)
//            swing    hanging arm swinging sideways, degrees      fout  forearm swinging out, elbow at the side
//            aout     whole arm sweeping out to the side          rot   forearm rotation: thumb up 0, palm down +
//            trot     forearm rotation from the line across the knuckles (thumbs-up fist = 0, palm down +), hand tracker
//                     only (handOnly: no body model; see js/handmeasure.js knuckleRot; the thumb isn't needed, so a
//                     tucked-in or hidden thumb doesn't matter). Zero is where the knuckles point at the start
//            tlean    the same turn as the patient sees it: leaning to their right + (either hand). For games
//                     where something on the screen tips or steers the way the hand does
//            wave     raised hand tipping side to side at the wrist, right +, hand tracker only
//            circX/Y  hand pointing at the camera: knuckles right + / up + of where they started, hand tracker only
//            wflex    wrist bend, back of the hand up +           wdev  wrist toward the thumb +
//            wheel    both hands turning a wheel, clockwise +
//            tfwd     trunk forward lean                          tside trunk side bend, right +
//            tturn    trunk rotation, right +                     ttall sitting up taller than at the start
//            shift    sideways weight shift (share of hip width x 60)
//            hturn    head turn, right +   hnod  head up + (from the start)   htilt  ear toward the right shoulder +
//            hflex    standing hip: thigh swung forward +, back - (extension), from hanging straight down, 3D
//            habd     standing hip: thigh out to that leg's side +, 3D (both from the pelvis' own directions, so they
//                     read the same wherever the camera stands)
//            ankle    toes up +           fout2 foot turned out +             kroll  knees rolled to the side
//            hspeed / fspeed  how fast the hand / foot moves (for shake, tap, push and throw games)
//            heel     heel lift, + = heel up       pumps / heelRaises  repetitions counted by the camera (sent as a tap)
//            shrug    the trained shoulder up toward the ear (shoulder widths x 100, from rest)
//            fturn    forearm turning out (+) or in (-) with the elbow tucked in, from the picture when facing the camera
//            apart    fists apart as the elbows go back: together in front 0, beside the body 100
//            punch    fist in front of the trunk, share of arm length x 100       punches   reach punches counted by the camera
//   deg    the game's size setting (S.amp) at levels 1, 2 and 3, in the measurement's own units. Each game sets its
//          targets from it (see each exercise's file), so for most exercises it is the target itself.
//   typed  { min, max }: the target can be typed in as any whole number in this range (Lantern Lift), on the setup
//          sheet and in the therapist's Target on the plan, besides the three levels and - and +
//   show   what the setup sheet says the target is, e.g. "arm raise" (with deg: "90° arm raise"); null = Easy/Medium/Hard
//   name, unit  the header gauge's name and unit when the reading isn't an angle in degrees
//   cam    where the camera goes (shown on the setup sheet)
//   sees   what the camera has to see (for the "step into view" message); {side} = the side being trained
//   tau, med, quiet   smoothing (see js/camtrack.js): glide time in seconds, readings to take the middle of, and the
//          size of trembling to ignore
//   aim    true: the hand has to point at the camera
//   fromStart  true: measured from where the patient settled in the first second (Steady Cup, Balance Hold: they
//          score holding still, wherever the hand or body rests). A number: the same, but the start counts as at
//          most that many degrees from upright (the seated and standing trunk exercises: a body that leans a little at
//          rest, or a camera that isn't quite level, no longer makes one side harder than the other)
//   form   form checks (js/cammeasure.js FORM): the ways of cheating the movement that the camera watches for and says
//          out loud, e.g. a hiked shoulder. A provider can allow a little shoulder hike for one patient (plan item
//          allowHike = 1) and, where `elbowChoice` is set, ask for the elbow bent instead of straight (item elbow = 1)
(() => {
"use strict";
const RC = window.RC;
const FRONT = "Face the camera, far enough back that it sees your head, both shoulders and both hands.";
const FRONT_ARM = "Face the camera, far enough back that it sees your head, both shoulders and your whole arm, even raised.";
const SIDE_ARM = "Turn sideways to the camera with your exercising arm nearest it. It needs to see your shoulder, elbow and hand.";
const TABLE_SIDE = "Sit at a table, side-on to the camera, with your exercising arm nearest it. Rest your forearm on the table, hand past the edge, in clear view.";
const TABLE_FRONT = "Sit at a table facing the camera. Rest your forearm on the table with your hand in clear view.";
const THUMB = "Sit at a table facing the camera, about an arm's length away. Rest your {side} forearm on the table, hand in a loose fist with your knuckles in clear view (your thumb can rest wherever is comfortable). Keep your other hand out of view.";
const THUMB_SEES = "your {side} knuckles";
const TRUNK = "Sit facing the camera, far enough back that it sees you from your head to your hips.";
// Standing trunk exercises: same view as TRUNK, standing, with something to hold.
const STAND_TRUNK = "Stand facing the camera, far enough back that it sees you from your head to your hips. Stand at a counter you can hold.";
const TRUNK_SIDE = "Sit side-on to the camera, far enough back that it sees you from your head to your hips.";
const HEAD = "Sit facing the camera, close enough that it sees your face and both shoulders clearly.";
const FOOT = "Put the camera to your side, low down, so it sees your knee, ankle and whole foot.";
const LYING = "Lie on your back with your knees bent. Put the camera at your feet so it sees your hips and knees.";
const ARMS = "your head, shoulders and arms", HANDS = "your {side} shoulder, elbow and hand", BODY = "your head, shoulders and hips", FACE = "your face and shoulders", FEET = "your {side} knee, ankle and foot";

const reach = { 1: 20, 2: 30, 3: 40 }; // pointer games: how far the pointer moves for each level (share of reach x 60)
const MOVES = {
  // ---- arm and shoulder
  lift: { axes: { pitch: "elev" }, form: ["hike", "lean", "elbow", "forward"], deg: { 1: 75, 2: 100, 3: 130 }, typed: { min: 15, max: 160 }, show: "arm raise", cam: SIDE_ARM, sees: HANDS },
  sideraise: { axes: { roll: "elev" }, form: ["hike", "lean", "elbow"], elbowChoice: true, deg: { 1: 60, 2: 90, 3: 130 }, show: "arm raise", cam: FRONT_ARM, sees: ARMS },
  scaption: { axes: { roll: "elev" }, form: ["hike", "lean", "elbow"], deg: { 1: 60, 2: 90, 3: 120 }, show: "arm raise", cam: FRONT_ARM, sees: ARMS },
  airplane: { axes: { roll: "elev" }, form: ["hike", "lean", "elbow"], deg: { 1: 50, 2: 60, 3: 70 }, cam: FRONT_ARM, sees: ARMS },
  cupmouth: { axes: { body: "cup" }, deg: { 1: 60, 2: 80, 3: 95 }, unit: "%", show: "of the way to your mouth", tau: 0.1, med: 3, cam: "Sit at a table, facing the camera straight on. It needs to see your whole face, both shoulders and the hand holding the cup.", sees: "your face and your {side} hand" },
  reach: { axes: { pitch: "handY", roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  push: { axes: { pitch: "push" }, form: ["lean"], deg: { 1: 55, 2: 68, 3: 80 }, unit: "%", name: "Arm reach", show: "of a full reach", tau: 0.1, med: 3, cam: SIDE_ARM, sees: HANDS },
  trace: { axes: { pitch: "handY", roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  gate: { axes: { yaw: "fturn" }, form: ["tucked", "hike"], deg: { 1: 20, 2: 35, 3: 50 }, show: "outward turn", tau: 0.1, med: 3, cam: FRONT, sees: HANDS },
  paint: { axes: { pitch: "handY" }, deg: reach, cam: FRONT, sees: ARMS },
  moon: { axes: { pitch: "elev" }, deg: { 1: 45, 2: 65, 3: 90 }, cam: SIDE_ARM, sees: HANDS },
  stir: { axes: { pitch: "handY", roll: "handX" }, deg: { 1: 15, 2: 20, 3: 25 }, cam: FRONT, sees: ARMS },
  pendulum: { axes: { roll: "swing" }, deg: { 1: 20, 2: 30, 3: 40 }, cam: FRONT_ARM, sees: ARMS },
  fruit: { axes: { roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  quickreach: { axes: { pitch: "handY", roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  reachturn: { axes: { pitch: "elev", roll: "rot" }, deg: { 1: 35, 2: 50, 3: 70 }, cam: FRONT_ARM, sees: ARMS },
  drawsword: { axes: { pitch: "elev", yaw: "aout" }, deg: { 1: 45, 2: 60, 3: 80 }, cam: FRONT_ARM, sees: ARMS },
  bowling: { axes: { acc: "hspeed" }, deg: reach, cam: SIDE_ARM, sees: HANDS },
  pressdown: { axes: { pitch: "press" }, deg: { 1: 60, 2: 90, 3: 120 }, show: "elbow straighten", cam: SIDE_ARM, sees: HANDS },
  spotlight: { axes: { pitch: "elev" }, deg: { 1: 45, 2: 65, 3: 90 }, cam: SIDE_ARM, sees: HANDS },
  tennis: { axes: { yaw: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  simon: { axes: { pitch: "handY", roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  sort: { axes: { roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  // ---- wrist and forearm (the camera sees the hand coarsely: keep it big in the picture)
  pour: { axes: { roll: "tlean" }, deg: { 1: 25, 2: 35, 3: 50 }, handOnly: true, tau: 0.1, med: 3, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  lock: { axes: { roll: "tlean" }, deg: { 1: 25, 2: 35, 3: 45 }, handOnly: true, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  maze: { axes: { pitch: "handY", roll: "handX" }, deg: reach, cam: FRONT, sees: ARMS },
  wristbend: { axes: { pitch: "wflex" }, deg: { 1: 15, 2: 25, 3: 40 }, show: "wrist lift", tau: 0.18, med: 5, quiet: 1.5, cam: TABLE_SIDE, sees: HANDS },
  wiper: { axes: { yaw: "wave" }, deg: { 1: 8, 2: 12, 3: 18 }, handOnly: true, name: "Side tip", show: "to each side", tau: 0.1, med: 3, quiet: 0.7, cam: "Sit at a table facing the camera, about an arm's length away. Rest your elbow on the table and hold your {side} hand up, palm toward the camera (fingers up, or a loose fist if they don't open: it follows your knuckles, not your fingertips). Keep your other hand out of view.", sees: "your {side} hand, held up" },
  steady: { axes: { pitch: "handY", roll: "handX" }, fromStart: true, deg: reach, cam: FRONT, sees: HANDS },
  key: { axes: { roll: "trot" }, deg: { 1: 25, 2: 35, 3: 50 }, handOnly: true, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  drawbridge: { axes: { pitch: "wflex" }, deg: { 1: 20, 2: 30, 3: 40 }, cam: TABLE_SIDE, sees: HANDS },
  wheel: { axes: { roll: "wheel" }, deg: { 1: 30, 2: 45, 3: 60 }, cam: FRONT, sees: "your shoulders and both hands" },
  wristcircle: { axes: { pitch: "circY", roll: "circX" }, deg: { 1: 12, 2: 16, 3: 22 }, handOnly: true, aim: true, name: "Wrist circle", show: "wide circle", tau: 0.09, med: 3, cam: "Sit at a table facing the camera. Rest your {side} forearm on the table so your hand points straight at the camera, wrist just past the edge. Keep your other hand out of view.", sees: "your {side} hand, pointing at the camera" },
  water: { axes: { yaw: "handX", pitch: "wflex" }, deg: { 1: 20, 2: 30, 3: 40 }, cam: FRONT, sees: HANDS },
  jar: { axes: { roll: "tlean" }, deg: { 1: 30, 2: 40, 3: 50 }, handOnly: true, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  scoophold: { axes: { pitch: "wflex" }, deg: { 1: 20, 2: 30, 3: 40 }, cam: TABLE_SIDE, sees: HANDS },
  fill: { axes: { roll: "trot" }, deg: { 1: 30, 2: 40, 3: 50 }, handOnly: true, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  soup: { axes: { roll: "rot", pitch: "cup60" }, deg: { 1: 25, 2: 35, 3: 45 }, cam: TABLE_FRONT, sees: "your face and your hand" },
  sail: { axes: { roll: "tlean" }, deg: { 1: 20, 2: 30, 3: 40 }, handOnly: true, name: "Forearm turn", cam: THUMB, sees: THUMB_SEES },
  // ---- hand
  shake: { axes: { acc: "hspeed" }, deg: reach, cam: FRONT, sees: HANDS },
  // ---- trunk and head
  lean: { axes: { pitch: "tfwd", roll: "tside" }, fromStart: 8, deg: { 1: 15, 2: 22, 3: 30 }, cam: TRUNK, sees: BODY },
  twist: { axes: { yaw: "tturn" }, deg: { 1: 20, 2: 30, 3: 45 }, cam: TRUNK, sees: BODY },
  balance: { axes: { pitch: "tfwd", roll: "tside" }, fromStart: true, deg: { 1: 10, 2: 15, 3: 20 }, cam: STAND_TRUNK, sees: BODY },
  floor: { axes: { pitch: "tfwd" }, fromStart: 8, deg: { 1: 20, 2: 30, 3: 40 }, cam: TRUNK_SIDE, sees: BODY },
  sidereach: { axes: { roll: "tside" }, fromStart: 8, deg: { 1: 10, 2: 15, 3: 20 }, cam: TRUNK, sees: BODY },
  rock: { axes: { pitch: "tfwd" }, fromStart: 8, deg: { 1: 15, 2: 25, 3: 35 }, cam: TRUNK_SIDE, sees: BODY },
  trunkcircle: { axes: { pitch: "tfwd", roll: "tside" }, fromStart: 8, deg: { 1: 10, 2: 14, 3: 18 }, cam: TRUNK, sees: BODY },
  standshift: { axes: { roll: "shift" }, deg: { 1: 30, 2: 45, 3: 60 }, cam: "Stand facing the camera, far enough back that it sees you from head to feet.", sees: "your whole body" },
  crossreach: { axes: { yaw: "tturn" }, deg: { 1: 20, 2: 30, 3: 40 }, show: "turn", cam: TRUNK, sees: BODY },
  leanhold: { axes: { pitch: "tfwd" }, fromStart: 8, deg: { 1: 15, 2: 22, 3: 30 }, cam: TRUNK_SIDE, sees: BODY },
  sidebendhold: { axes: { roll: "tside" }, fromStart: 8, deg: { 1: 12, 2: 18, 3: 24 }, cam: TRUNK, sees: BODY },
  slalom: { axes: { roll: "tside" }, fromStart: 8, deg: { 1: 10, 2: 12, 3: 15 }, cam: STAND_TRUNK, sees: BODY },
  chestup: { axes: { pitch: "ttall" }, deg: { 1: 12, 2: 16, 3: 20 }, cam: TRUNK_SIDE, sees: BODY },
  neckturn: { axes: { yaw: "hturn" }, deg: { 1: 35, 2: 50, 3: 65 }, cam: HEAD, sees: FACE },
  nod: { axes: { pitch: "hnod" }, deg: { 1: 25, 2: 35, 3: 45 }, cam: HEAD, sees: FACE },
  gaze: { axes: { yaw: "hturn" }, deg: { 1: 30, 2: 40, 3: 50 }, cam: HEAD, sees: FACE },
  eartilt: { axes: { roll: "htilt" }, deg: { 1: 20, 2: 30, 3: 40 }, cam: HEAD, sees: FACE },
  // ---- standing hip (Dec 2026, Spero Rehab): forward, out to the side and back in one rep. The provider can keep it to one
  // direction (plan item dirs: 1 forward, 2 side, 3 back; js/games/trunk2.js). deg is the forward swing; side is 0.7 of
  // it and back 0.45 (the hip opens less that way). First guesses, to be tuned with therapists.
  hip3way: { axes: { pitch: "hflex", roll: "habd" }, form: ["standlean", "knee"], dirChoice: true, deg: { 1: 20, 2: 30, 3: 40 }, show: "forward swing", tau: 0.1, med: 3, cam: "Stand at a counter, holding it with your other hand, turned halfway toward the camera (about a quarter turn), far enough back that it sees you from shoulder to foot. Your exercising leg is the one nearest the camera.", sees: "your hips and your {side} leg" },
  kneerolls: { axes: { roll: "kroll" }, deg: { 1: 15, 2: 25, 3: 35 }, cam: LYING, sees: "your hips and knees" },
  // ---- ankle and foot (side view; a webcam sees the foot coarsely)
  foottilt: { axes: { pitch: "ankle" }, deg: { 1: 12, 2: 18, 3: 25 }, cam: FOOT, sees: FEET },
  ankletrace: { axes: { pitch: "ankle", roll: "fout2" }, deg: { 1: 10, 2: 15, 3: 20 }, cam: FOOT, sees: FEET },
  toetap: { axes: { acc: "fspeed" }, deg: reach, cam: FOOT, sees: FEET },
  anklecircles: { axes: { pitch: "ankle", roll: "fout2" }, deg: { 1: 10, 2: 14, 3: 18 }, cam: FOOT, sees: FEET },
  anklerock: { axes: { roll: "fout2" }, deg: { 1: 16, 2: 24, 3: 30 }, cam: FOOT, sees: FEET },
  gaspedal: { axes: { pitch: "ankle" }, deg: { 1: 10, 2: 15, 3: 20 }, cam: FOOT, sees: FEET },
  // ---- counted by the camera (these used to need a Done press): "pumps", "heelRaises" and "punches" count each full swing of
  // at least `deg` up and back down (the Done button still works too)
  anklepump: { axes: { pitch: "ankle", acc: "pumps" }, deg: { 1: 15, 2: 20, 3: 28 }, show: "toes up and down", cam: FOOT, sees: FEET },
  shrugs: { axes: { pitch: "shrug" }, form: ["headtilt"], deg: { 1: 5, 2: 7, 3: 9 }, name: "Shoulder up", unit: "", tau: 0.1, med: 3, cam: HEAD, sees: FACE },
  bladesqueeze: { axes: { pitch: "apart" }, deg: { 1: 60, 2: 75, 3: 90 }, name: "Elbows back", unit: "%", show: "elbows back", tau: 0.1, med: 3, cam: "Sit facing the camera, on a stool or the front of a chair, far enough back that it sees your head, both elbows and both fists.", sees: "both shoulders, elbows and fists" },
  scappunch: { axes: { pitch: "punch", acc: "punches" }, form: ["elbow", "lean"], deg: { 1: 4, 2: 6, 3: 8 }, name: "Fist forward", unit: "%", med: 3, cam: "Sit side-on to the camera with your exercising arm nearest it, far enough back that it sees your head, hip and your arm held out in front.", sees: "your hip and your {side} arm held out in front" },
  heelraise: { axes: { pitch: "heel", acc: "heelRaises" }, deg: { 1: 6, 2: 9, 3: 12 }, show: "heel lift", cam: "Put the camera to your side, low down, so it sees your whole foot from heel to toes.", sees: "your heel and toes" },
};
// Games played by picking things on the screen, where the camera can follow the hand as a pointer instead of the
// mouse: rest the pointer on a card to pick it. Optional: the setup sheet offers it beside the ordinary Start.
// deg is how far the hand moves to cross the screen (share of arm length x 60), the same at every level, because
// the level changes the puzzle, not the reach.
const POINT_REACH = { 1: 25, 2: 25, 3: 25 };
const POINT = {};
for (const id of ["trail", "pairs", "tower", "rotate", "ruleswitch", "cancel"]) POINT[id] = { axes: { pitch: "handY", roll: "handX" }, deg: POINT_REACH, cam: FRONT, sees: ARMS, label: "Following your hand", unit: "" };
// Grasp and pinch exercises, counted from the hand tracker alone (MediaPipe Hand Landmarker, js/hand-worker.js; no
// body model). `read` is the score js/handmeasure.js gives the game (how open the hand is, or a pinch's gap); the
// game (js/games/hand4.js) learns the patient's own range and counts. Hold times per level are in that file.
const HAND_CAM = "Sit at a table facing the camera, about an arm's length away. Rest your elbow on the table and hold your {side} hand up, palm toward the camera, with nothing in it. Keep only that hand in view.";
const HAND_SEES = "your {side} hand, palm toward the camera";
const HAND_EX = {
  grip: { read: "open", cam: HAND_CAM, sees: HAND_SEES },
  tippinch: { read: "tip", cam: HAND_CAM, sees: HAND_SEES },
  keypinch: { read: "key", cam: HAND_CAM, sees: HAND_SEES },
  tripod: { read: "tripod", cam: HAND_CAM, sees: HAND_SEES },
};
// Wrist and forearm exercises also run the hand tracker beside the body model: its knuckles give the hand's
// direction far better than the body model's three hand points (js/camtrack.js, handAxes).
const WRIST = new Set(["rot", "wflex", "wdev"]);
for (const m of Object.values(MOVES)) if (Object.values(m.axes).some((a) => WRIST.has(a))) m.hands = true;
const UNIT_SHOW = (m) => !m.show ? null : m.unit === "%" ? "%" : "°";
const cap = (s) => s[0].toUpperCase() + s.slice(1);
for (const [id, m] of Object.entries(MOVES)) {
  const d = RC.exercise(id); if (!d) continue;
  // header gauge: name and unit (m.name / m.unit where the reading isn't an angle)
  Object.assign(d, { camera: true, camMount: m.cam, levelDeg: m.show ? m.deg : null, typedDeg: m.show && m.typed ? m.typed : null, camLabel: m.show, camUnit: m.unit != null ? m.unit : UNIT_SHOW(m), camName: d.camName || m.name || (m.show ? cap(m.show) : "Movement") });
}
for (const [id, m] of Object.entries(POINT)) { const d = RC.exercise(id); if (d) Object.assign(d, { camPoint: true, camMount: m.cam }); }
for (const [id, m] of Object.entries(HAND_EX)) { const d = RC.exercise(id); if (d) Object.assign(d, { camera: true, camHand: true, camMount: m.cam, levelDeg: null, camLabel: null, camUnit: "%", camName: "Hand closed" }); }
RC.CamMoves = { MOVES, POINT, HANDS: HAND_EX };
})();
