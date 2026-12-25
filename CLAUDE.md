# ReConnect

Home stroke rehab prototype (Sling Health neuroscience team, UT Austin). A provider assigns a 30-day plan; the
patient plays exercises in front of a computer's webcam, or on a phone or tablet by itself with its front camera
and touch (Dec 2026). Not a medical device.

- **Live site:** https://bhuvankanna.github.io/ReConnect/ (GitHub Pages, `main` branch, repo root). The root is the home
  page (`index.html`); the app itself is `app.html`.
- **Repo:** https://github.com/BhuvanKanna/ReConnect
- Static files only, no build step. A push to `main` deploys automatically.

`README.md` is the full description of the app (features, the 137 exercises, phone⇄computer message format,
privacy, known limits). Read it before larger changes.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html`, `demo.html`, `clinics.html`, `css/site.css`, `DESIGN.md` | Public site (Dec 2026 redesign; the look is in `DESIGN.md`). Home page (what ReConnect is, how a plan works, sign-in), **Demo** (`demo.html`: scroll to play seven exercises' real "Watch how" animations; `js/site.js` drives `RC.moveDemo.frame` from `js/guides.js`, `js/moveart.js` and `js/movedemo.js`, with `js/site-rc.js` setting up `RC` first) and **For clinics** (`clinics.html`). Fonts are self-hosted (`fonts/`, `css/fonts.css`, also used by the app). The home page loads no app scripts. A browser that is already signed in (`mend.session` in localStorage) is sent straight to `app.html`; `index.html#home` skips that, and the app's logo links there. Don't put clinic names, logos, outcome numbers or compliance claims on it without Bhuvan's OK |
| `app.html` | Computer app shell: sign-in screen, patient portal (library, Today bar), provider portal, pairing panel. `app.html#patient`, `#provider` and `#demo` open that step of sign-in, and `#demo/<exercise id>` opens the demo on that exercise's setup sheet (handled at the end of `js/app.js`; the Demo page links these) |
| `css/app.css` | Theme (Fredoka font throughout, matches the logo) |
| `js/` | Plain scripts sharing a `window.RC` namespace; no modules, no bundler |
| `js/plan.js`, `js/data.js` | Pure plan rules (including the patient's streak and per-exercise bests) and storage (accounts, sign-in session, plans, sessions; sample data for the tests only), unit-tested in Node |
| `js/login.js` | Sign-in screen: choose Patient or Provider. With the accounts server: patients use username + password, providers email + password, and sign-up needs a facility join code. Local mode (no server): patients pick their name |
| `js/cloud.js` | Accounts server client (`RC.cloud`), on when `MEND_API_URL` is set in `js/config.js`: sign-in, pulls the account's data into the local cache, and sends every save through an outbox that retries while offline |
| `js/patient.js` | Patient home (Today bar, today's assigned exercises only, side panel), the **My progress** page (`#vMine`), and demo mode (`RC.demoMode`: "Try the demo" on the sign-in screen opens the full library, nothing saved) |
| `js/bodyparts.js` | The body part each exercise targets (`RC.PARTS`, `RC.partOf`) and its medical name (`RC.medName`: the `movement` field). The provider's picker groups by body part. A new movement exercise needs an entry (the smoke test checks) |
| `js/voice.js` | Read aloud (`RC.voice`): the setup sheet's "Read it to me", and with Voice on, spoken banner cues during play. Browser speech only |
| `js/kit.js` | Shared building blocks: rep counter, tilt cursor, answer cards, keypad, guided session |
| `js/games/*.js` | One file per library section (arm, wrist, hand, trunk, memory, ...). `arm4.js` has the shoulder-blade exercises (Thumbs-Up Raise, and Shoulder Shrugs (only the trained shoulder counts; the other one's rise is taken off), Shoulder Blade Squeeze (facing the camera: fists together, then split apart, so front and back are two clear places) and Reach Punches, all measured by the camera) |
| `js/guides.js`, `js/moveart.js` | The setup sheet before each exercise (`renderSetup()` in `js/engine.js`). `guides.js`: the words for every exercise, keyed by id (goal, getting ready, 4-5 numbered steps, what one rep is, a tip, the rep's name). Written for older stroke patients and children: short sentences, everyday words, one action per step. `moveart.js`: the poses and views of each movement exercise, drawn from joint angles (once the two-panel "Move like this" picture, now shown only where there is no demo). A new exercise needs a guide entry (the smoke test checks) and, if it moves, an art entry |
| `js/movedemo.js` | The "Watch how" card on the setup sheet (Dec 2026): a looping animated demo for every exercise, like a short how-to video. Movement exercises move between `moveart.js`'s start and end poses (and back), with the working joint ringed, the path dotted, an arrow, a "Hold" bar where the guide says hold, and a caption naming the body part and motion (`DEMO`: "Right elbow: Bend your elbow to bring the cup to your mouth."). One-sided exercises are mirrored for a left-side patient. Its own shapes: `hside` (grips and pinches seen from the thumb side, so a pinch shows as an O; Key Pinch adds a key-turn clip for Medium and Hard), `fingers` (Thumb Touches, palm toward you), `fist` (forearm turns on the camera: a thumbs-up fist; Turn the Key turns the thumb out to the patient's side, palm up, and Pour the Tea shows both ways because the game alternates), a back view toward the screen for Reach Targets, Quick Reach and Trace It, a top view for Stir the Pot, Cup to Mouth from the front (it faces the camera), one small tablet scene with a tapping finger per touch game (`SCREENS`), the eyes under a screen, mirror therapy, mental practice, buttons, knife and fork. Every demo also draws the screen with its camera, labelled "Screen" with where it goes ("in front of you", "at your side", "low, at your side", "at your feet", "palm faces it"), taken from the exercise's camera setup text: `SCR_IDS` picks the spot, `SCR_AT` draws it (seen from behind, in profile, or as a bar from above), mirrored with a left-side demo but never its words; on a touch device it is a propped-up phone. Play/Pause, Again and Slower; reduced motion starts paused. A new exercise needs a `DEMO` entry and a `SCR_IDS` spot unless it is played on the screen (`tests/movedemo.test.js` checks) |
| `js/link.js`, `js/config.js` | `config.js`: the accounts server address (`api.reconnectrehab.app` on that domain, the workers.dev address elsewhere). `link.js` is a stub since phone pairing was taken out (Dec 2026): it keeps `RC.Link`, `sendPhone`, `pushStatus` and friends as no-ops so the games and engine don't change. Bring pairing back with `docs/phone-pairing.md` |
| `js/device.js`, `js/mobile.js`, `manifest.webmanifest` | The site on a phone or tablet by itself (Dec 2026). `device.js` (loaded right after `core.js`) sets `RC.device` (`touch`, `phone`, `name`, `here` = "this phone") and the `touch`/`phone` classes on `<html>`. `mobile.js` (loaded last, does nothing without touch): `body.playing`/`body.briefing` classes, `--ph` (the play header's height) so the stage fills the screen, Screen Wake Lock while an exercise is open, the camera window's shape from the video and its big "finding" state while `Game.camLost`. CSS: the `html.touch` rules at the end of `css/app.css`; a computer never matches them. Camera on touch devices: "full" model, no RTMPose, 640×480, 15 Hz (`startCam` in `camtrack.js`). Eye exercises don't use the camera on a phone (`off("phone")` in `eyes.js`). Narrow-stage layouts (under ~520-600 px wide) in `kit.js` Guided, `hand4.js`, `memory2.js` StudyPick, `reasoning2.js` Errands and `hand2.js` Mole. The manifest and `brand/icon-192.png`/`icon-512.png` are for Add to Home Screen. `tests/phone_test.py` checks it all, and that a computer is unchanged |
| `js/orient.js`, `js/input.js` | Phone angles. Pitch and roll are absolute, measured against gravity (`Orient.frame(q, flip, true)`): only the hold (flat, upright, on edge) comes from the phone's position when an exercise starts. There is no "center" step |
| `site/`, `_headers`, `.assetsignore` | The site as a Cloudflare Worker for its own domain (not live yet; see `site/README.md`). `_headers` sets security headers there; GitHub Pages ignores it. A new inline `<script>` in a page needs its hash in `_headers` |
| `relay/` | Cloudflare Worker: accounts API (`src/api.js`, D1 database, schema in `relay/migrations/`). Facilities and their join codes are made with `relay/scripts/facility.mjs`; a provider sees only their facility's patients. Patients can't delete their session history (no such route). The phone relay (`src/index.js`, `/ws`) is still in the Worker but no page uses it. See `relay/README.md` |
| `js/scene3d.js`, `js/lift3d.js`, `js/pour3d.js`, `js/tilt3d.js`, `js/drive3d.js` | 3D scenes for Lantern Lift, Pour the Tea, Ear to Shoulder and Steering Wheel: shared three.js loader and renderer, then one scene per exercise. Each game keeps a 2D fallback in its `js/games/*.js` file and frees its scene through `G.dispose()` |
| `js/play3d.js`, `js/play3d-scenes.js` … `js/play3d-scenes5.js` | 3D scenes for the other 69 motion exercises (every phone-motion exercise is 3D; the Dec 2026 camera leg exercises borrow a scene, and Hip Three-Way has none yet). The game keeps scoring and gives a `view()` (each engine in `js/moves.js` and `RC.kit.Reach` have one, as do the games with their own code in `arm.js`, `wrist.js`, `trunk.js`, `memory.js` and `reasoning.js`); `RC.Play3D.wrap(game, id)` swaps the drawing for the scene registered under `id` plus a gauge chosen by `view().type`. Scene files share helpers through `RC.Play3D.lib` (set in `play3d-scenes2.js`, extended in `play3d-scenes3.js` and `play3d-scenes4.js`, so keep that load order). A scene can set `flip` to run its gauge the other way or `gauge: "none"` to hide it. Games whose layout depends on the stage size expose `onStage(W, H)`. Falls back to the flat drawing only until three.js has loaded or where there is no WebGL: `js/scene3d.js` never switches 3D off for good (a slow computer only lowers sharpness, a scene that errors is rebuilt through `RC.Scene3D.guard`, a lost WebGL context gets a new renderer, and failed loads are retried). `tests/scene3d_test.py` checks this |
| `js/twist3d.js`, `js/twist-animals.js`, `js/twist-scenes.js` | Trunk Twist's look-around worlds: the shape kit and world (also used by `tilt3d.js`, `drive3d.js` and the `play3d-scenes` files), the animals to find, and the nine scenes the patient picks from |
| `js/camtrack.js`, `js/camera.js`, `js/pose-worker.js`, `js/rtm-worker.js`, `js/bodypose.js` | Camera tracking during exercises, camera only (the phone's orientation is not used: a wrist flick threw it off). The **Camera** button in the play header, or **Start with camera** on the setup sheet, opens a small corner window (the game keeps the stage). `camera.js` sends each frame to two workers at once: MediaPipe Pose heavy (`pose-worker.js`: finds the person, visibility, 3D) and RTMPose-m on WebGPU (`rtm-worker.js`: more precise joint positions, benchmarked in `tools/pose-bench/`); without WebGPU MediaPipe runs alone. At most 20 readings a second, steps down if the game drops below 40 fps, and draws the skeleton on the frame it measured. Form checks (`form` in `js/cammoves.js`, `CamMeasure.formIssue`): Lantern Lift, Side Raise and Gate Swing watch for a hiked shoulder, leaning, a bent elbow, the arm going out to the side, or the elbow leaving the side, and say a short reminder (at most every 5 s each); counts go in the session's extra lines. The provider can allow a little shoulder hike per plan item (`allowHike: 1`) and ask for Side Raise with the elbow bent (`elbow: 1`). `camtrack.js` feeds the measured angle into the game for exercises in its `BODY` table (`js/cammoves.js` lists them, `js/cammeasure.js` measures them), gliding between readings (`tau`, `med`, `quiet` per exercise). **It only ever measures the side being trained** (`S.side`); it never switches to the better-seen side, and when that side is out of view the game waits (only Seated March uses both legs in turn). Cup to Mouth faces the camera: the mouth is worked out from the eyes and nose (`mouthAt`). Push Away is how far the hand is in front of the shoulder as a share of the arm (a place, not a speed); `bodypose.js` turns landmarks into joint angles. A summary is saved on the session (`entry.cam`) and as readable lines in `extra`. `js/imu.js` (`RC.LimbFusion`, camera + phone fusion) is kept for the camera lab only. Unit tests: `tests/bodypose.test.js`, `tests/cammeasure.test.js`, `tests/imu.test.js`; whole games from made-up readings: `tests/camgames_test.py` |
| `js/camlegs.js` | The hip and knee exercises played with the camera only (Knee Straighten, Mini Squats, Bridges, Knees Apart, Side-Lying Leg Lift, Knee Lift Hold, Seated March, Sit to Stand, Seated Cycling, Penalty Kick, and from Dec 2026 Clamshells, Straight Leg Raise, Heel Slides and Standing Knee Curl): one table with the angle measured, the target at each level and how it drives the game. Ankle exercises are in `js/cammoves.js`, which also lists the camera-counted Heel Raises and Ankle Pumps (`pumps`, `heelRaises`: each full up-and-down swing is sent to the guided game as a Done tap) and `POINT`: the six pointer games (Trail Connect, Card Pairs, Tower Puzzle, Turn the Shape, Rule Switch, Cancel It), where the setup sheet offers **Start with camera** beside the mouse and the hand steers the pointer | Leg form checks (Dec 2026, Spero Rehab; `form` in the LEGS table, `FORM` in `js/cammeasure.js`): Clamshells (hips rolling back, feet apart), Side-Lying Leg Lift (hips rolling), Knees Apart (leaning), Straight Leg Raise (knee bending), Standing Knee Curl (thigh coming forward, leaning). Hip Three-Way (forward, side, back in one rep; standing) is in `js/cammoves.js` (`hflex`/`habd`: the thigh's direction in the pelvis' own frame, 3D) and the provider can keep it to one direction (plan item `dirs`). Toes Up Hold went into Foot Lift and Heel-Toe Rock into Ankle Pumps (Dec 2026; old plans switched in `js/data.js`). The degree targets of the Dec 2026 leg exercises are first guesses. The provider can also set any exercise's target in degrees, in steps of 5 (plan item `deg`; a session fills it when its target reaches it, `js/plan.js`)
| `js/hand-worker.js`, `js/handmeasure.js`, `js/games/hand4.js` | Webcam hand tracking (MediaPipe Hand Landmarker, `vendor/mediapipe/hand_landmarker.task`, in its own worker; `RC.Camera.start({ hands: true, pose: false })`). The grasp and pinch exercises (Grip & Release, Fingertip Pinch, Key Pinch, Tripod Pinch: `HANDS` in `js/cammoves.js`) run the hand tracker alone; `hand4.js` is their game, which learns the patient's own open-to-closed range and counts a rep for each held close (`HandMeasure.gripCounter`; Done still counts one). `js/hand3d.js` draws them: one jointed 3D hand that opens and closes as far as the patient's (squeeze a lemon, pick a blueberry, turn a key, pick up a pencil). Tripod Pinch replaced Pen Grip Drawing (Dec 2026; old plans are switched over in `js/data.js`): all three tips have to meet. `HandMeasure.sideLock` follows the trained hand only and says so when the other one is shown. Forearm rotation (Pour the Tea, Turn the Key, Combination Lock, Open the Jar, Fill to the Line, Sail the Boat: `handOnly` in `js/cammoves.js`) is measured from the line across the knuckles, hand tracker only (Dec 2026, asked for by Spero Rehab's therapists: the thumb is lost when it points down or tucks in): the patient starts in a thumbs-up fist, zero is where the knuckles point in the first second, and the knuckle line's turn around the hand's own axis is the rotation, whatever the fingers and thumb do (`HandMeasure.knuckleRot`; games that tip something left or right on the screen use `knuckleLean`, + = to the patient's right for either hand; `thumbRot` is kept for the tests). Key Pinch on Medium and Hard also needs the key turned while pinching (`knuckleYaw`, `turn` in `hand4.js`). Wrist Wiper (hand held up, palm to the camera: `wave`) and Wrist Circles (hand pointing at the camera: `pointing`; the game waits when it isn't) are `handOnly` too. The other wrist exercises run the hand tracker beside the body model: its knuckles give the hand's direction for wrist bend and side-bend (`handAxes` in `js/camtrack.js`). Reps only, never finger angles in degrees (too rough on a webcam). Unit tests: `tests/handmeasure.test.js`; browser check: `tests/handcam_test.py` |
| `js/games/eyes.js`, `js/eyetrack.js`, `js/eyemath.js` | Eye movement exercises in Visual scanning: Quick Looks (saccades: look to a dot, read its letter; the first eight targets go once to each area around the cross, then most go to the areas missed, this session's and the last one's: `fieldPick` in `eyemath.js`, saved as `entry.eye.field`) and Follow the Dot (smooth pursuit: tap when it turns green). Both ask before using the camera and score without it. With it, `eyetrack.js` runs MediaPipe Face Landmarker (`vendor/mediapipe/face_landmarker.task`) on the main thread, a 9-dot calibration maps iris position to the stage, and `eyemath.js` (pure, unit-tested in `tests/eyemath.test.js`) times eye jumps and scores following. Summary saved as `entry.eye`; no video saved. `tests/eyes.test.js` plays both with a pretend camera |
| `js/fusion.js`, `js/imu.js` | Camera + phone fusion, kept (unit-tested, not loaded) from the camera lab, which went to the `phone-pairing-archive` branch with phone pairing |
| `vendor/` | three.js r170 (all MIT), MediaPipe tasks-vision 0.10.21 with the lite/full/heavy pose models, the face landmarker and the hand landmarker models (Apache-2.0), ONNX Runtime Web 1.31.1 (MIT) and RTMPose-m (Apache-2.0; see `vendor/rtmpose/README.md` on its training data). Loaded by relative path; don't move them |
| `brand/` | Logo, icon and favicons |
| `docs/exercise-catalog.md` | Sources for every exercise |
| `docs/hand-tracking/` | Research on webcam hand tracking (Dec 2026): the recommendation, options and licences, accuracy evidence. Read its `README.md` before changing hand tracking |
| `docs/superpowers/` | Design spec and implementation plan from the Oct 2026 plans/library redesign |
| `tests/` | Node unit tests, engine test, Playwright end-to-end smoke test |

## Develop and test

```bash
python -m http.server 8000             # open http://localhost:8000 (home page) or /app.html (the app)
node --test "tests/*.test.js"          # plan, storage, rep-counter unit tests
python tests/engines_test.py           # plays every motion exercise at all three levels
python tests/scene3d_test.py           # 3D stays on through slow frames, scene errors and a lost WebGL context
python tests/handcam_test.py           # hand tracker loads and answers, models switch per exercise (fake camera)
python tests/settings_test.py          # every setting on every setup sheet works and reaches the game
python tests/camgames_test.py          # reworked camera games played from made-up readings: right counts, only the trained side
python tests/phone_test.py             # the site on a phone: layout upright and on its side, touch, camera settings, computer unchanged
python tests/smoke_test.py             # end to end, local mode (needs: pip install playwright && python -m playwright install chromium)
node tests/api_test.mjs                # accounts server: facility access, limits on wrong guesses
python tests/cloud_test.py             # accounts on several devices, facility codes (both start their own `wrangler dev`; apply migrations --local first, see relay/README.md)
```

The site runs on Cloudflare at https://reconnectrehab.app (see `site/README.md`); GitHub Pages still serves `main` too.

## Conventions

- Keep it static: no frameworks, bundlers or build steps (GitHub Pages serves files as-is; keep `.nojekyll`).
- Each exercise has three levels and an assignable amount (reps, rounds or time). Motion exercises should each be
  a distinct phone movement in a distinct phone position (duplicates were removed in Oct 2026).
- The setup sheet's settings must reach the game: an exercise uses `S.reps` for its goal and `S.amp`/`S.deg` for its
  target, never its own number. Degrees and reps can be set with − and + too, also on assigned work (`tests/settings_test.py`).
- Run the unit tests (and the smoke test for UI/pairing changes) before committing.
- Never commit tokens or credentials; never force-push.

## Working from more than one computer

Two people edit this repo from separate computers, with Claude Code and Cursor: Bhuvan (GitHub `BhuvanKanna`,
the repo owner) and Basant (GitHub `BasantKanna`, a collaborator with push access). GitHub is the only thing
the computers share. Each person commits under their own git identity; the repo and live site stay under
`BhuvanKanna`. Because two people may work at the same time, always sync first, and keep each response's
changes small so auto-sync rebases cleanly.

1. Start by syncing. **Claude Code does this automatically:** a SessionStart hook runs
   `.claude/hooks/auto-pull.sh` when a session starts (also on resume and `/clear`), fetches GitHub and pulls
   `main` if this computer is behind (`--rebase --autostash`, never discards local work). It prints a one-line
   "Auto-pull" message. On a conflict it backs out and says to run `/sync-repo`. Other agents (Cursor, Codex)
   should run `bash .claude/hooks/auto-pull.sh` at the start of a session, or follow
   `.claude/skills/sync-repo/SKILL.md` when asked to "sync repo".
   - **Open Claude Code in the repo root** (the folder containing this file and `.claude/`). Project skills
     like `/sync-repo` and these hooks only load from the folder Claude Code was started in; starting it in a
     parent folder means none of them appear.
2. Make changes, run the tests above.
3. Changes are pushed automatically (below).

### Every change is pushed automatically

- **Rule:** every change, app code and context files alike, is committed and pushed to GitHub right after
  the response that made it, so the other computer always has the latest version.
- **Claude Code does this automatically.** `.claude/settings.json` has a Stop hook that runs
  `.claude/hooks/auto-sync.sh` after every response. The script commits all changes (respecting
  `.gitignore`), pulls with rebase, and pushes. It prints a one-line "Auto-sync" message saying what it
  pushed or what failed. A new or changed hook only loads after restarting Claude Code (or opening `/hooks`).
- **Safety:** files that look like secrets (`.env*`, `.dev.vars`, `*.pem`, `*.key`, names containing
  `secret` or `credential`) and files over 50 MB are never auto-committed; they are reported instead. It
  skips the run if a merge or rebase is in progress, and never force-pushes.
- **Pushing to `main` deploys the live site** (GitHub Pages), so run the tests before ending a response that
  changed app code, and don't leave half-finished app changes at the end of a response.
- **Other agents (Cursor, Codex):** after making changes, run `bash .claude/hooks/auto-sync.sh` yourself at
  the end of each response.
- Keep durable knowledge here, not in Claude's memory folder (`~/.claude/...`), which is per machine and
  does not sync. `.claude/settings.local.json` is for per-machine settings and is git-ignored.
- `.gitattributes` keeps `.sh` files on LF line endings so the hook runs on Windows.
