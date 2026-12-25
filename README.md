# ReConnect

<img src="brand/reconnect-logo.svg" alt="ReConnect" width="360">

Home stroke rehab with a provider plan. A therapist assigns a 30-day plan of exercises; the patient opens
ReConnect on a computer or on a phone or tablet by itself, sees **today's goals** at the top, does them in front of
the camera (or by touch), and can practise anything else in the library as bonus work. The provider sees what was assigned,
what was done, and what was extra.

**Live site:** https://bhuvankanna.github.io/ReConnect/

Built as a prototype for the Sling Health neuroscience team at UT Austin. Not a medical device.

## Sign in: patient and provider portals

The site opens on a home page that explains ReConnect and links to sign-in and the demo. The app (`app.html`) opens on a sign-in screen: choose **I'm a patient** or **I'm a therapist**. The header then shows who is
signed in and a **Sign out** button; there is no switch between the two portals.

### Accounts on any device (accounts server)

When `MEND_API_URL` is set in `js/config.js`, accounts and data live on the accounts server (the relay
Worker plus a Cloudflare D1 database; setup in `relay/README.md`), so you can sign in on any computer and
see the same plans and sessions.

- **Facilities:** every account belongs to one facility (a clinic). Sign-up asks for the facility's
  **join code** (like `ABCD-2345`) and shows the facility's name once it's typed. Every provider at a facility
  sees and plans for every patient there, and no one else's. The site's owners make facilities and hand out
  their codes with `relay/scripts/facility.mjs` (see `relay/README.md`); a leaked code can be replaced.
- **Patients** sign in with a **username and password**. They can create their own
  account (name, username, password, affected side, facility code), or a provider can create one for them at
  the provider's facility. If a patient forgets their password, the provider sets a new one from the patient's
  page (**Set a new password**).
- **Providers** sign in with an **email and password**.
- **Wrong guesses are limited:** 8 wrong passwords lock that account's sign-in for 15 minutes, as do 40 from one
  network, and 20 wrong facility codes from one network. Passwords are at least 8 characters.
- The browser keeps a copy of the signed-in account's data, so the app stays fast. Every change is saved
  locally at once and sent to the server; if the connection drops, the header says so and the changes are
  sent when it's back. Other devices pick up changes when the window is focused and every minute.
- **Sign out** removes the account's data from that browser.
- `js/cloud.js` is the client; `relay/src/api.js` the server; `tests/cloud_test.py` tests it with several
  browsers acting as separate devices, and `tests/api_test.mjs` tests the server's access rules and limits.

### Local mode (no accounts server)

With `MEND_API_URL` empty, everything stays in one browser:

- **Patients** tap their name from the list (patients the provider added, or who signed up), or tap **I'm new**
  to create an account with their name and affected side. No password: it's remembered in this browser.
- **Providers** sign in with an email and password, or create a provider account. Each provider has their own
  **My patients** list with a search box. Patients a provider adds go straight onto that list. Patients who sign
  up themselves appear under **New sign-ups** for every provider until one taps **Add** (patients saved before
  provider lists existed show there too).
- Accounts, plans and sessions are saved in **this browser only**, so both portals
  have to be used on the same computer and browser to see each other's data. The provider password is stored as a
  salted PBKDF2 hash (`js/login.js`); it keeps the portals apart on a shared computer but is not real security.
- The app starts empty. The old demo patients (Bhuvan K. and Basant K.) and the provider's **Reset demo data**
  button were removed in Dec 2026; browsers that still had the demo data drop it once on their next visit
  (patients people added themselves stay). The sample data remains in `js/data.js` (`resetDemo()`) for the tests.

- **Provider:** pick a patient (or add one), set a start date, and build the 30-day plan: choose a day, add
  exercises with their level and reps or time. For exercises measured in degrees, **Target** sets the goal itself in
  steps of 5 (between or past the three levels); Hip Three-Way can be kept to one direction. The exercise picker is grouped by **body part** (Shoulder, Elbow,
  Forearm, Wrist, Hand & fingers, Neck, Trunk & core, Hip, Knee, Ankle & foot, Standing & balance, then the
  thinking skills), and each exercise leads with its medical name ("Shoulder flexion · arm raise") with the
  game's name second (`js/bodyparts.js`); mark rest days, and **Copy week 1 to all weeks**. Standing
  exercises (7 of them: Sit to Stand, Balance Hold, Standing Weight Shift, Mini Squats, Ski Slalom, Standing Knee Curl and Hip Three-Way) stay
  locked until you turn them on for that patient. The **Progress** tab
  shows days done, extra sessions, a 30-day adherence strip and every session tagged Assigned, Extra or Before plan,
  with **Export CSV** and **Print report**.
- **Patient:** sees **only today's assigned exercises**, each labelled with the body part it works, and does them in
  any order; the day is done when every one has a tick. No library, no other days' exercises (to avoid overdoing
  it). The Today bar shows today's assigned exercises and starts the next one with the provider's settings.
  When they're all done it says so, and anything played after that counts as bonus practice. **My progress** shows
  the patient's own days-in-a-row streak, plan days done, total sessions and minutes, the 30-day plan as a
  day-by-day calendar, and each exercise played with how often, when last, how it usually felt and the biggest
  movement (first time and best, phone sessions only).
- **How did that feel?** After each exercise the patient taps Easy, Just right, Hard or It hurt. The answer is
  saved with the session and shown in the session log, the provider's Progress table and the CSV. "It hurt" tells
  the patient to stop that exercise for today; the provider sees a Pain tag on the patient and an alert listing
  anything reported painful in the last 14 days.
- **Read aloud:** every setup sheet has a **Read it to me** button that reads the goal, today's amount, the steps,
  the tip and the safety line. **Voice on** (next to Sound in the exercise header) reads the sheet by itself and
  speaks short cues while playing (the banner's words, such as "Hold it there"), plus the result. It uses the
  browser's built-in speech (`js/voice.js`); word games and the guided therapy sessions keep their own speech.

Real provider and patient accounts, a server and remote reports are the next step; the data model (patients,
plans, sessions tagged with `patientId` and `assigned`) is built so that move doesn't mean starting over.

- **Try the demo:** on the sign-in screen, opens the full library of every exercise without an account. Nothing
  is saved; **Exit demo** returns to sign-in.

## How it's played

Open the site on a computer with a webcam (Chrome, Edge, Safari or Firefox). Movement exercises are measured by
the webcam; touch and thinking exercises use the mouse or a touchscreen. Pairing a phone as a motion controller
was taken out of the site in Dec 2026; [`docs/phone-pairing.md`](docs/phone-pairing.md) says how to bring it back.
The phone sections further down describe that archived mode.

### On a phone or tablet by itself (Dec 2026)

The whole site also runs on a phone or tablet alone, in Safari or Chrome (https is needed for the camera). The
movement exercises use the phone's **front camera**, and touch takes the mouse's place. What is different there
(`js/device.js` decides, `js/mobile.js` and the `html.touch` rules at the end of `css/app.css` do it; a computer
never gets them):

- **The exercise screen fills the phone.** The page header steps aside while an exercise is open, the play header
  is one compact row (Sound, Voice and Camera become icons), and the stage takes the rest of the screen, upright
  or on its side. The setup sheet keeps **Start** at the bottom of the screen while it scrolls.
- **Where to put the phone.** Each camera exercise's setup sheet says where to stand the phone for it (on a table,
  on the floor for ankle work, upright for whole-body work, on a chair beside the bed for lying-down work), and
  "Read it to me" reads that too. Once it starts, the camera window stays big in the middle until the camera can
  see the patient, then shrinks to its corner. It takes the picture's own shape (tall when the phone is upright).
- **A lighter camera.** The "full" body model (it can still step down to "lite"), no RTMPose, a 640 × 480
  picture and at most 15 readings a second, so the game keeps its frame rate. Hand tracking is unchanged.
- **The screen stays on** during exercises (Screen Wake Lock, where the browser allows it), and sounds play once
  the screen has been touched (phones block sound before that).
- **Eye movement exercises** (Quick Looks, Follow the Dot) don't use the camera on a phone: a phone screen is too
  small for eye movements to be measured. They are played and scored by taps, and say so.
- Pointer games don't offer "Start with camera" on a touch screen: a finger is easier.
- **Add to Home Screen** opens ReConnect full screen like an app (`manifest.webmanifest`, `brand/icon-*.png`).
  Nothing is cached for offline use.

## The 137 exercises

| Section | Exercises |
| --- | --- |
| Arm & shoulder (24) | Lantern Lift, Side Raise, Reach Targets, Cup to Mouth, Push Away, Trace It, Swing the Gate, Paint the Fence, Follow the Moon, Stir the Pot, Pendulum Swing, Fruit Catch, Quick Reach, Reach and Turn, Draw the Sword, Bowling, Press Down, Aim the Spotlight, Tennis Swing, Airplane Arms, Thumbs-Up Raise (scaption); camera-counted Shoulder Shrugs, Shoulder Blade Squeeze, Reach Punches |
| Wrist & forearm (16) | Pour the Tea, Combination Lock, Tilt Maze, Wrist Bend, Wrist Wiper, Steady Cup, Turn the Key, Raise the Drawbridge, Steering Wheel, Wrist Circles, Water the Plants, Open the Jar, Scoop and Hold, Fill to the Line, Spoon the Soup, Sail the Boat |
| Hand & fingers (24) | Finger Tap, Finger Rhythm, Dial a Number, Pinch & Place, Whack-a-Mole, Piano Scales, Drum Roll, Tap the Beat, Number Hunt, Type the Word, Count the Taps, Peg Board, Shake the Bottle; counted by webcam hand tracking: Grip & Release, Fingertip Pinch, Key Pinch, Tripod Pinch; follow-along Putty Squeeze, Finger Curls, Thumb Touches, Clothespins, Coins, Buttons, Knife & Fork |
| Trunk & legs (41) | Lean & Shift, Trunk Twist, Sit to Stand, Balance Hold, Seated March, Reach to the Floor, Side Reach, Forward and Back, Trunk Circles, Knee Straighten, Knees Apart, Foot Lift, Ankle Trace, Toe Taps, Bridges, Standing Weight Shift, Mini Squats, Lean Forward and Hold, Reach Across, Head Turns, Yes Nods, Gaze Stabilization, Ear to Shoulder, Side Bend Hold, Knee Lift Hold, Penalty Kick, Ankle Circles, Ankle In and Out, Gas Pedal, Seated Cycling, Side-Lying Leg Lift, Knee Rolls, Ski Slalom, Sit Up Tall, Clamshells, Straight Leg Raise, Heel Slides, Standing Knee Curl, Hip Three-Way (all camera only), Heel Raises, Ankle Pumps (these two counted by the camera; Done still works) |
| Therapy sessions (2) | Mirror Therapy, Mental Practice |
| Visual scanning (5) | Cancel It, Look Left Search, Find the Middle; eye movements: Quick Looks (saccades), Follow the Dot (smooth pursuit) |
| Attention (5) | Quick Catch, Go / No-Go, Night Watch, Two at Once, Trail Connect |
| Memory (7) | Memory Moves, Card Pairs, N-Back, Number Span, Word Recall, Shopping List, Names & Faces |
| Reasoning (8) | Sort It, Tower Puzzle, Errand Planner, What Comes Next, Turn the Shape, Make Change, Tell the Time, Rule Switch |
| Language (5) | Name It, Word to Picture, Word Web, Finish the Sentence, Spell It |

The 169 motion-tracked exercises were cut to 74 in October 2026: each one left is a distinct phone movement
in a distinct phone position, and the rest were the same movement under a different name. In the library, a search box finds exercises by name, movement, body area or description (every word typed must match), and **How you play** filters by Movement, Touch or Follow along. Every exercise has three levels and an assignable amount (reps,
rounds or time). On the setup sheet, − and + set any number of repetitions or degrees in between, also for assigned
work (the sheet says when less than the plan was picked, which won't tick it off).

The camera follows only the side being trained. It never switches to the other arm, hand or leg because it is easier to
see; when the trained side is out of view, the game waits and says so.

Before each exercise starts, a setup sheet explains it in plain words for older stroke patients and
children: the goal and what happens in the game, today's amount, a picture of how to hold the phone, a
"Watch how" animation (a short looping cartoon of the exercise: the figure moves from the start position to the
end and back, the joint doing the work is ringed, an arrow shows the way, and a line names the body part and the
motion, such as "Right forearm: Start with your thumb on top. Turn your forearm until your palm faces up";
touch games show a finger tapping on a tablet, eye exercises show the eyes moving while the head stays still;
one-sided exercises are drawn on the patient's affected side; every demo shows where the screen and its camera go, such as in front of you, at your side or low at your side; Pause, Again and Slower), four or five
numbered steps with one action each, what counts as one repetition, a tip and a safety line for the position
(seated, standing at a counter, lying down, head movements). The words are in `js/guides.js`, the poses in
`js/moveart.js` and the animations in `js/movedemo.js`.

The 3D scenes stay on: a slow computer gets a lower-resolution picture rather than the flat one, a scene
that hits an error rebuilds itself, and a lost graphics context or failed download is retried. **About these exercises** in the
app, and [`docs/exercise-catalog.md`](docs/exercise-catalog.md), list the programs and studies each one comes from.

## What gets measured

- **Every session:** reps or rounds, time, the settings it was played at, whether it filled an assigned item, and
  how it felt (if the patient answered).
- **Motion:** pitch and roll measured against gravity (absolute: level or upright is 0, there is no "center"), and speed peaks per repetition (a simplified
  version of mRehab's smoothness score). Exercise-specific results such as best lift, sway, taps per second.
- **Brain exercises:** accuracy, reaction or decision time, and task-specific results (missed on the left vs right
  for scanning, longest span, rule changes found, hints used).
- **Eye movements (optional camera):** Quick Looks and Follow the Dot ask before using the camera and work without
  it (letters read right, green flashes caught). With it, a 9-dot calibration (about 15 seconds) maps where the
  irises sit to a point on the screen, using MediaPipe Face Landmarker on this computer (`js/eyetrack.js`, maths in
  `js/eyemath.js`). Quick Looks then reports how long the eyes take to start each jump (left and right
  separately), how much of the jump they make, and jumps the wrong way or too early. Follow the Dot reports the
  share of time the eyes stayed on the dot, how far they run behind it, how much of its movement they make, and
  catch-up jumps a second. Saved on the session as `entry.eye`, with the calibration's miss. A webcam sees the
  iris as a few pixels, so expect the gaze point to be off by about a tenth of the screen: the numbers are
  measured from where the eyes were just before each jump, and a steady offset is taken out of "on the dot", but
  they are a guide for the therapist, not a clinical eye-tracking test. Glasses, low light, a light behind the
  person and head movement make them worse; if the face is lost for 8 seconds the exercise carries on without the
  camera.

## How it works

The whole app is static files, which is why it can run on GitHub Pages.

- `index.html` is the public home page (`css/site.css`); it links into the app at `app.html#patient`,
  `#provider` or `#demo`, and sends a browser that is already signed in straight to `app.html`.
- `app.html` is the app shell; `css/app.css` the theme; `js/` the app, loaded as plain scripts sharing a `window.RC`
  namespace. `js/plan.js` (plan rules) and `js/data.js` (accounts, sign-in, storage, and the sample data used by the tests) are pure and unit-tested in Node.
  Each library section is one file in `js/games/`; shared building blocks (rep counter, tilt cursor, answer cards,
  keypad, guided session) are in `js/kit.js`.
- All 76 phone-motion exercises are 3D scenes, built on three.js loaded on demand by `js/scene3d.js`. Each falls back to a flat
  2D view if WebGL isn't available, and steps down on a slow computer (lower resolution and no shadows first,
  then the 2D view if it still runs under about 22 frames a second):
  - **Lantern Lift** (`js/lift3d.js`), first person: the patient's own arm lifts a lantern into a gold ring,
    and each rep lights a lantern in the garden. Its targets are 75°, 100° and 130°, and any whole number from 15° to
    160° can be typed in instead, on the setup sheet and in the therapist's Target on the plan (`typed` in
    `js/cammoves.js`).
  - **Pour the Tea** (`js/pour3d.js`): a teapot over a kitchen table tips with the forearm and pours a real
    stream into a glass cup with a green fill line. Too fast splashes tea onto the table, pouring past the
    line overflows the cup, and full cups slide to a row at the back. A speed meter and turn arrows sit on top.
  - **Trunk Twist** (`js/twist3d.js`, `js/twist-scenes.js`, `js/twist-animals.js`): turning the shoulders looks
    around a full 3D world, picked on the setup screen from nine: Jungle, Dinosaur Valley, Outer Space, Coral
    Reef, Farm, Snowy North, Tropical Island, Blossom Garden and Desert Pyramids. An animal (or rocket, or
    balloon) appears on one side; holding still on it finds it, then the next one appears on the other side.
    Every scene is built from code (no image or model files) with the same seeded shape kit.
  - **Ear to Shoulder** (`js/tilt3d.js`): a balance game on a pier at sunset. The whole picture slowly tips,
    tipping the board so a beach ball starts to roll; tipping the head the other way levels the picture. A
    spirit level at the bottom shows how close to level it is. Hold it level, then it tips the other way.
  - **Steering Wheel** (`js/drive3d.js`), first person from the driver's seat of a little convertible on an
    endless country road (meadow, village, farm, forest, lake). The wheel and the patient's hands turn exactly
    as far as the phone does, and the car moves across the three lanes with the wheel. Each gate has a green
    arch over one lane and barriers in the others; a green marker by the wheel shows where to turn it. Gates
    mostly sit in the outside lanes and swap sides, so reaching one takes a 30° turn at level 1, 42° at
    level 2 and 54° at level 3.
  - The other 71 keep their own scoring (the shared engines in `js/kit.js` and `js/moves.js`, or the game's own
    code) and only swap the picture. Each game gives a `view()` of what it is doing (how far you have moved, the
    target, the hold timer, the reps); `js/play3d.js` wraps the game, draws its scene from that, and lays a gauge
    on top that shows the movement against the green target zone (a slider, a round pad for circles and leans,
    or step chips for two-step moves) plus the reps done. The scenes are in `js/play3d-scenes.js` to
    `js/play3d-scenes5.js`, one per exercise:
    - **Arm and shoulder:** Swing the Gate (a sheep walks through the farm gate), Paint the Fence (each stroke
      paints a picket), Pendulum Swing (a bunny on a rope swing; each swing blooms a flower), Press Down (pump
      water and a duckling hops in), Tennis Swing (hit the ball machine's balls), Airplane Arms (fly through the
      golden rings), Side Raise (a scarecrow lifts its arm with you and a bird lands on its hand), Reach Targets
      (point a torch at the lit window of an apartment block and the animal inside waves), Cup to Mouth (sip hot
      cocoa by the fire), Push Away (slide a curling stone to the rings while penguins sweep), Trace It
      (skywriting with a little plane), Follow the Moon (keep your lantern beside the moon over a night lake),
      Stir the Pot (stir the camp soup; each circle adds a vegetable), Fruit Catch (slide the basket under falling
      fruit), Quick Reach (bop the mole that pops up), Reach and Turn (reach for the door handle, turn it, and a
      friend waves), Draw the Sword (pull the sword from the stone; banners rise on the castle), Bowling (stop the
      ball on the green mat to knock the pins flying) and Aim the Spotlight (keep the light on the acrobat).
    - **Wrist and forearm:** Turn the Key (a treasure chest opens), Raise the Drawbridge, Open the Jar, Wrist
      Circles (light up a Ferris wheel, going the way the arrow shows), Water the Plants (aim, then pour; the plants grow), Wrist
      Bend (strike the garden gong; the koi jump), Wrist Wiper (wipe the rain off the windscreen), Steady Cup
      (carry lemonade on a tray with a bubble level), Scoop and Hold (scoop ice cream onto cones for the queue),
      Fill to the Line (pour lemonade for thirsty animals), Spoon the Soup, Sail the Boat (stay between the buoys),
      Combination Lock (dial the code and the safe opens) and Tilt Maze (a wooden labyrinth that tilts with your
      hand).
    - **Trunk, legs and balance:** Lean & Shift (lean to feed the duck with the ring), Balance Hold (keep a block
      tower steady), Seated March (march the animal parade down the village street), Sit to Stand (stand to see
      the balloons over the hedge), Reach to the Floor (gather eggs with a grabber), Side Reach (pick apples),
      Forward and Back (row a boat), Trunk Circles (a panda's hula hoops), Knee Straighten (kick a ball into the
      net), Knees Apart (a butterfly opens its wings), Foot Lift (a marble run), Ankle Trace (a crab draws in the
      sand), Toe Taps (the animal band's drum), Bridges (a rope bridge rises out of the creek), Standing Weight
      Shift (a penguin waddles to its family), Mini Squats (a frog hops across the lily pads), Lean Forward and
      Hold (blow out the birthday candles), Reach Across (feed the animals over the fence), Head Turns (bird
      watching), Yes Nods (owl up, koi down), Gaze Stabilization (keep your eyes on the golden star while the
      lanterns and constellations light up), Side Bend Hold (heel the sailboat over), Knee Lift Hold (a hot-air
      balloon), Penalty Kick, Ankle Circles (the potter's wheel), Ankle In and Out (rock the cradle), Gas Pedal
      (match the speed on the sign), Seated Cycling, Side-Lying Leg Lift (raise the toll gate for the cars), Knee
      Rolls (paint a rainbow), Ski Slalom and Sit Up Tall (a sunflower stands up to the sun). The leg exercises
      added in Dec 2026 borrow a scene: Clamshells the butterfly, Straight Leg Raise the toll gate, Heel Slides the
      frog and Standing Knee Curl the farm gate. Hip Three-Way shows its three steps as cards (no 3D scene yet).
    - **Hand and brain:** Shake the Bottle (a snow globe; each shake builds the village inside), Grip & Release
      (squeeze lemons), Fingertip Pinch (pick blueberries), Key Pinch (turn the key of a chest), Tripod Pinch (pick up
      a pencil with three fingertips), Memory Moves (four bell flowers round a frog ring in order; repeat the pattern)
      and Sort It (turn toward the basket whose sign names the word's group).
Phone pairing (archived Dec 2026, on the `phone-pairing-archive` branch; see [`docs/phone-pairing.md`](docs/phone-pairing.md)) worked like this:

- The computer registers a 6-digit code (`mend-rehab-<code>`) with the free [PeerJS](https://peerjs.com) broker and
  shows it as a QR code. `phone.html` connects by that code and the two talk over a WebRTC data channel.
- If a relay is configured (`js/config.js`, see [`relay/README.md`](relay/README.md)), the computer also registers
  the code with it, and the phone tries it first. The relay is a small Cloudflare Worker that passes the same
  messages over WebSockets, so pairing works across any two networks (mobile data, school or clinic Wi-Fi). If
  the relay can't be reached, the phone falls back to the direct PeerJS link.

Messages are small JSON objects:

- phone → computer: `{type:"m", t, b, g, a, mag, lin, gr, ag}` (t: phone clock ms; gr: gyroscope deg/s; ag: acceleration with gravity) (tilt, heading, acceleration), `{type:"tap", key}`, `{type:"hb"}` every 2 s, `{type:"bye"}`, `{type:"recenter"}`
- computer → phone: `{type:"status", …}`, `{type:"pad", layout, labels}`, `{type:"haptic", pattern}`, `{type:"calibrated"}`, `{type:"replaced"}`

The computer treats 6 seconds without a message as a disconnect. A pad exercise then keeps going with on-screen keys.

### Privacy note

Only angles and taps travel between the devices; nothing identifies the person. Camera video (body and eye
tracking) is processed on the computer and never saved or sent; only the summary numbers are saved with the session. The PeerJS broker sees the
pairing code; so does the relay, if you use one (it only forwards messages and stores nothing). A real clinical version should run its own broker and TURN server and store data in a
HIPAA-eligible backend.

## Develop and test

```bash
python3 -m http.server 8000            # then open http://localhost:8000 (home page) or /app.html
node --test "tests/*.test.js"          # plan, storage and rep-counter unit tests
python3 tests/engines_test.py          # plays every motion-library exercise to the end at all three levels
python3 -m pip install playwright && python3 -m playwright install chromium
python3 tests/smoke_test.py            # end to end: pairing, phone pad, all games, Today flow, provider, every exercise
python3 tests/settings_test.py         # every setting on every exercise works and reaches the game
python3 tests/camgames_test.py         # camera games played from made-up readings
python3 tests/phone_test.py            # the site on a phone: layout upright and on its side, touch, camera settings, computer unchanged
python3 tests/smoke_test.py --families memory,language   # just some exercise groups
python3 tests/smoke_test.py --site https://<user>.github.io/<repo>/
(cd relay && npm install && npx wrangler dev)                          # local relay on :8787
python3 tests/smoke_test.py --relay http://127.0.0.1:8787 --relay-only  # pair only through the relay
```

The phone page needs https to read motion sensors, so test phone control on the deployed site or through a tunnel.

## Known limits

- **Pairing across networks:** without the relay, the direct link usually only works when the phone and computer
  share a network. Deploy the relay ([`relay/README.md`](relay/README.md)) and set its address in `js/config.js`.
- iPhones don't vibrate from web pages, so haptic feedback works on Android only.
- **On a phone:** the camera exercises were checked in a headless browser at phone sizes with a pretend camera,
  not yet on real phones. How well tracking holds up on a given phone's front camera, and its frame rate, still
  need trying on real devices. A small phone screen is hard to read from across the room; a tablet is easier.
- Pictures in the language exercises use the device's emoji font, so they look different on different systems.
- Nothing here is clinically validated. Talk to the care team before using it with a patient.

## Credits

- [PeerJS](https://github.com/peers/peerjs) 1.5.4, MIT license (`vendor/peerjs.LICENSE`)
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 by Kazuhiko Arase, MIT license (header of `vendor/qrcode.js`)
- [three.js](https://threejs.org) r170, MIT license (`vendor/three/LICENSE`), for the 3D exercises
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) via Google Fonts, SIL Open Font License (also used for the logo wordmark)

ReConnect's own code is MIT licensed; see `LICENSE`.
