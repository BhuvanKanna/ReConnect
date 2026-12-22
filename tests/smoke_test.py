"""End-to-end smoke test for ReConnect.

Opens the computer page and a simulated phone in headless Chromium, pairs them through
PeerJS, plays one full Lantern Lift session, then plays every activity to completion
with a pretend camera or the mouse, then walks the patient Today flow.

Usage:
    pip install playwright && python -m playwright install chromium
    python tests/smoke_test.py                                   # serves this folder locally, public PeerJS broker
    python tests/smoke_test.py --site https://USER.github.io/REPO/   # test the deployed site
    python tests/smoke_test.py --broker localhost:9000           # use a local broker (npx peerjs --port 9000)
    python tests/smoke_test.py --relay http://127.0.0.1:8787 --relay-only   # pair only through the relay (cd relay && npx wrangler dev)
    python tests/smoke_test.py --no-phone                        # skip pairing (offline runs)

Exit code 0 means every check passed.
"""
import argparse, collections, datetime, re, functools, http.server, json, math, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--site", help="Base URL of a deployed site. Default: serve this repo on localhost.")
ap.add_argument("--broker", help="host:port of a local PeerJS server instead of the public one.")
ap.add_argument("--relay", help="Relay URL to use (sets MEND_RELAY_URL), e.g. http://127.0.0.1:8787.")
ap.add_argument("--relay-only", action="store_true", help="Block PeerJS so pairing must go through --relay (simulates different networks).")
ap.add_argument("--skip-games", action="store_true", help="Only test phone pairing.")
ap.add_argument("--no-phone", action="store_true", help="Skip the phone pairing section.")
ap.add_argument("--quick", action="store_true", help="Skip the free-play run of every exercise (faster iteration).")
ap.add_argument("--families", help="Comma list: only run these exercise-family checks (implies --no-phone --quick).")
ap.add_argument("--no-families", action="store_true", help="Everything except the exercise-family checks (run those beside it with --families).")
args = ap.parse_args()
if args.families:
    args.no_phone = args.quick = True
ONLY = set(args.families.split(",")) if args.families else None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
failures = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


if args.site:
    base = args.site.rstrip("/") + "/"
else:
    # Threaded: the page loads ~17 scripts in parallel, which a single-threaded server refuses.
    socketserver.ThreadingTCPServer.daemon_threads = True
    socketserver.ThreadingTCPServer.request_queue_size = 64
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_address[1]}/"

# Local mode (accounts in this browser): the accounts server is tested by tests/cloud_test.py.
init = 'window.MEND_API_URL = "";'
if args.broker:
    host, port = args.broker.split(":")
    init += "window.MEND_PEER_OPTS = " + json.dumps({"host": host, "port": int(port), "path": "/", "secure": False}) + ";"
if args.relay:
    init += "window.MEND_RELAY_URL = " + json.dumps(args.relay) + ";"

# Movement exercises are played with the camera. Here a pretend one: window.__ang = { pitch, roll } in degrees on a
# scale where 30 is the exercise's target, whatever its level asks for (tests/camgames_test.py tests the measuring).
init += """
document.addEventListener("DOMContentLoaded", () => setTimeout(() => {
  if (!window.RC || !RC.CamTrack) return;
  RC.CamTrack.enable = () => {};
  RC.CamTrack.input = (def) => {
    const G = RC.Game, S = G && G.inst && G.inst.S; if (!def || !def.camera || !window.__ang || !S) return null;
    const mv = RC.CamMoves.MOVES[def.id], k = (S.amp || 30) / 30, keys = mv ? Object.keys(mv.axes) : ["pitch"], a = window.__ang;
    const out = { pitch: a.pitch * k, roll: a.roll * k, yaw: a.roll * k, acc: 0, demo: false }, v = out[keys[0]] || 0;
    return { angles: out, value: v, shown: v, unit: "" };
  };
}, 0));
"""

AMP = 30
errors = []

with sync_playwright() as p:
    b = p.chromium.launch()
    desk = b.new_context(viewport={"width": 1366, "height": 900})
    desk.add_init_script(init)
    if args.relay_only:
        desk.route("**/vendor/peerjs.min.js", lambda r: r.abort())
    con = desk.new_page()
    con.on("pageerror", lambda e: errors.append("computer: " + str(e)))
    # ---- home page (index.html): signed out it stays put, and its links open the right sign-in step
    con.goto(base)
    check(con.is_visible("#heroTitle"), "a signed-out browser sees the home page")
    con.click("#start a[href='app.html#provider']")
    con.wait_for_selector("#loginProvider")
    check(con.url.endswith("/app.html"), "the home page's provider link opens provider sign-in")
    con.goto(base + "app.html")
    # ---- sign-in screen: a new browser starts empty and signed out
    check(con.is_visible("#vLogin") and not con.is_visible("#navPatient") and not con.is_visible("#conn"), "a new browser opens on the sign-in screen")
    check(con.evaluate("window.__mend.data.patients().length") == 0, "the app starts with no patients")
    con.click("#loginAsPatient")
    check("No patients yet" in con.inner_text("#login"), "patient sign-in with no accounts says so")
    con.click("[data-step='patientNew']"); con.fill("#lpName", "Pat Q."); con.click("#loginPatientNew button[type=submit]")
    check(con.is_visible("#vPatient") and con.inner_text("#whoName") == "Pat Q.", "a patient can create an account and lands on Today")
    con.click("#signOut")
    check(con.is_visible("#vLogin"), "Sign out returns to the sign-in screen")
    con.click("#loginAsPatient"); con.locator(".login-name", has_text="Pat Q.").click()
    check(con.is_visible("#vPatient"), "a patient signs back in by tapping their name")
    con.click("#signOut"); con.click("#loginAsProvider"); con.click("[data-step='providerNew']")
    con.fill("#lnName", "Dr. Test"); con.fill("#lnEmail", "test@example.org"); con.fill("#lnPass", "correct horse"); con.click("#loginProviderNew button[type=submit]")
    con.wait_for_selector("#vProvider:not([hidden])")
    check(con.inner_text("#whoName") == "Dr. Test" and con.locator("#pvPatients .pt").count() == 0, "a new provider starts with an empty patient list")
    check(con.locator("#pvSignups .pv-signup", has_text="Pat Q.").count() == 1, "a patient's own sign-up shows under New sign-ups")
    con.click("#pvSignups .pv-approve")
    check(con.locator("#pvPatients .pt", has_text="Pat Q.").count() == 1 and con.locator("#pvSignups").count() == 0, "Add moves the sign-up onto the provider's list")
    check(not con.is_visible("#navPatient"), "the provider portal has no patient tabs")
    con.click("#signOut"); con.click("#loginAsProvider")
    con.fill("#lvEmail", "test@example.org"); con.fill("#lvPass", "wrong password"); con.click("#loginProvider button[type=submit]")
    con.wait_for_selector("#loginErr:not([hidden])")
    check(con.is_visible("#vLogin"), "a wrong password does not sign in")
    con.fill("#lvPass", "correct horse"); con.click("#loginProvider button[type=submit]")
    con.wait_for_selector("#vProvider:not([hidden])")
    check(True, "the provider signs back in with the right password")
    con.reload()
    check(con.is_visible("#vProvider"), "sign-in survives a reload")
    # sample patients for the rest of the test: both have plans; add one without a plan for free play and plan building
    con.evaluate("window.__mend.data.resetDemo(); window.__mend.data.savePatient({ id: 'p_new', name: 'New P.', side: 'right', enabled: {} })")
    # free play runs in demo mode (no account, every exercise open, nothing saved); a reload stays in the demo
    con.evaluate("window.__mend.data.signOut(); RC.goHome()")
    con.click("#loginDemo")
    con.reload()
    check(con.is_visible("#demoBar") and con.inner_text("#signOut") == "Exit demo" and con.locator("#library .tile").count() == con.evaluate("RC.EXERCISES.length"), "Try the demo opens every exercise, and a reload stays in the demo")
    missing_part = con.evaluate("RC.EXERCISES.filter(d => !RC.partOf(d.id)).map(d => d.id)")
    check(not missing_part, f"every exercise has a body part in js/bodyparts.js (missing: {missing_part})")
    missing = con.evaluate("RC.EXERCISES.filter((d) => d.id[0] !== '_' && !(RC.GUIDES[d.id] && RC.GUIDES[d.id].goal && RC.GUIDES[d.id].steps.length >= 3)).map((d) => d.id)")
    check(not missing, f"every exercise has setup instructions in js/guides.js (missing: {missing})")
    n_saved = con.evaluate("window.__mend.data.sessions().length")

    def set_reps(n):
        btn = con.locator(f"#setReps button[data-v='{n}']")
        if btn.count() and btn.is_enabled():
            btn.click()

    # ---- simulated phone
    if not args.no_phone and not con.is_visible("#conn"):
        print("SKIP pairing a phone: switched off in the app (PHONE in js/app.js)")
    elif not args.no_phone:
        con.wait_for_function("/^\\d{6}$/.test(document.getElementById('pCode').textContent.trim())", timeout=20000)
        code = con.inner_text("#pCode").strip()
        check(True, f"computer registered pairing code {code}")
        check(con.locator("#qrBox svg").count() == 1, "QR code rendered")
        mob = desk.browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                       permissions=["accelerometer", "gyroscope", "magnetometer"])
        if init:
            mob.add_init_script(init)
        if args.relay_only:
            mob.route("**/vendor/peerjs.min.js", lambda r: r.abort())
        ph = mob.new_page()
        ph.on("pageerror", lambda e: errors.append("phone: " + str(e)))
        ph.goto(base + f"phone.html?c={code}")
        ph.wait_for_selector("#vMotion:not([hidden])", timeout=10000)
        ph.wait_for_function("document.getElementById('pillText').textContent.startsWith('Paired')", timeout=20000)
        check(True, "phone paired with computer")
        ph.click("#btnMotion")
        ph.wait_for_selector("#vLive:not([hidden])", timeout=5000)

        def orient(beta, gamma):
            ph.evaluate(f"window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{{alpha:0,beta:{beta},gamma:{gamma}}}))")

        orient(5, 0)
        con.wait_for_function("document.getElementById('connText').textContent === 'Phone connected'", timeout=8000)
        check(True, "computer receives phone motion")

        con.click(".tile[data-id='lift']")
        set_reps(6)
        con.click("#goStart")
        def ramp(a, b_, dur):
            n = int(dur / 0.04)
            for i in range(n + 1):
                con.evaluate(f"window.__ang = {{ pitch: {a + (b_ - a) * (0.5 - 0.5 * math.cos(math.pi * i / n))}, roll: 0 }}"); time.sleep(0.04)

        for _ in range(9):  # 6 reps needed; spare cycles
            ramp(0, 0, 0.7); ramp(0, 34, 1.2); ramp(34, 34, 1.8); ramp(34, 0, 1.2)
            if con.is_visible("#again"):
                break
        ramp(0, 0, 1.0)
        done = con.is_visible("#again") or con.wait_for_selector("#again", timeout=6000)
        check(bool(done), "Lantern Lift completes while a phone is paired")
        check("Session complete" in ph.inner_text("#stTitle"), "phone shows the session result")
        con.click("#home")

        # ---- touch exercises steered with the phone's tilt cursor calibrate first
        con.evaluate("""RC.register({ id: "__cursortest", name: "Cursor test", section: "memory", control: "touch", cursor: true,
            movement: "test", desc: "test", source: "test", how: ["a", "b", "c"], params: { reps: null, level: [1, 2, 3], durationS: null },
            make: (S) => { const G = RC.kit.base(S, 1); G.update = () => {}; G.status = () => ({ title: "Cursor test", text: "" }); G.stats = () => []; G.draw = () => {}; return G; } }); RC.patient.render()""")
        con.click(".tile[data-id='__cursortest']")
        check("Hold the phone" in con.inner_text("#sheet"), "tilt-cursor exercises say how to hold the phone")
        con.click("#goStart")
        con.wait_for_function("window.__mend.Game.state === 'play'", timeout=3000)
        check(True, "tilt-cursor exercises start straight away (angles are absolute, no centering step)")
        con.evaluate("window.__mend.Game.finishNow()")

        # ---- phone touch pad, and falling back to the stage when the phone goes away (Review Focus 5)
        con.evaluate("""RC.register({ id: "__padtest", name: "Pad test", section: "hand", control: "touch", pad: "keys",
            movement: "test", desc: "test", mount: "", source: "test", how: ["a", "b", "c"], params: { reps: null, level: [1, 2, 3], durationS: null },
            make: (S) => { const G = RC.kit.base(S, 99), kp = RC.kit.Keypad({ labels: ["1","2","3","4","5","6","7","8","9","←","0","OK"] }); let last = null;
              G.update = () => {}; G.status = () => ({ title: "Tap a key", text: String(last) }); G.stats = () => [];
              G.pad = (e) => { last = e.key; }; G.pointer = (e) => { if (e.type === "down") { const k = kp.hit(e.x, e.y); if (k) last = k; } };
              G.draw = (g, W, H) => { g.fillStyle = RC.T.stage; g.fillRect(0, 0, W, H); kp.place({ x: W * 0.3, y: H * 0.2, w: W * 0.4, h: H * 0.7 }); kp.draw(g, last); };
              G.debug = () => ({ last, rects: kp.rects }); return G; } }); RC.patient.render()""")
        con.click(".tile[data-id='__padtest']")
        con.click("#goStart")
        ph.wait_for_selector("#pad:not([hidden]) button", timeout=8000)
        check(ph.locator("#pad button").count() == 12, "phone shows a 12-key touch pad")
        ph.click("#pad button[data-key='5']")
        con.wait_for_function("window.__mend.Game.inst && window.__mend.Game.inst.debug().last === '5'", timeout=8000)
        check(True, "a tap on the phone pad reaches the exercise")
        ph.close()
        con.wait_for_function("document.getElementById('bTitle').textContent.includes('Phone disconnected')", timeout=30000)
        check(con.evaluate("window.__mend.Game.state") == "play", "exercise keeps running when the phone disconnects")
        r = con.evaluate("window.__mend.Game.inst.debug().rects['7']"); bx = con.locator("#stageWrap").bounding_box()
        con.mouse.click(bx["x"] + r["x"] + r["w"] / 2, bx["y"] + r["y"] + r["h"] / 2)
        check(con.evaluate("window.__mend.Game.inst.debug().last") == "7", "stage keys take over after the phone disconnects")
        con.evaluate("window.__mend.Game.finishNow()")

    if not args.skip_games:
        # ---- helpers for mouse-mode play
        if con.is_visible("#conn"):  # pairing drawer holds the mouse toggle
            con.click("#conn")
            if con.is_enabled("#useMouse") and not con.is_checked("#useMouse"):
                con.click("#useMouse")
            con.keyboard.press("Escape")
        BX = {}

        def setang(pitch, roll):
            bx = BX.get("b") or con.locator("#stageWrap").bounding_box(); BX["b"] = bx
            con.evaluate(f"window.__ang = {{ pitch: {pitch}, roll: {roll} }}")
            con.mouse.move(bx["x"] + (roll / 120 + 0.5) * bx["width"], bx["y"] + (0.5 - pitch / 120) * bx["height"])

        def mramp(p0, r0, p1, r1, dur):
            n = max(1, int(dur / 0.03))
            for i in range(n + 1):
                u = 0.5 - 0.5 * math.cos(math.pi * i / n)
                setang(p0 + (p1 - p0) * u, r0 + (r1 - r0) * u); time.sleep(0.03)

        title = lambda: con.evaluate("(() => { const i = window.__mend.Game.inst; return i ? i.status().title : '' })()")
        state = lambda: con.evaluate("window.__mend.Game.state")

        def run(gid, step, limit, label=None):
            """The setup sheet is open: start in mouse mode and play until results."""
            set_reps(6)
            con.click("#goStart")
            setang(0, 0); time.sleep(0.3)
            t0 = time.time()
            while state() != "results" and time.time() - t0 < limit:
                step()
            check(state() == "results", label or f"{gid} completes in mouse mode")

        def play(gid, step, limit):
            if con.is_visible("#btnBack"):
                con.click("#btnBack")
            con.click(f".tile[data-id='{gid}']")
            run(gid, step, limit)

        lift_step = lambda: (mramp(0, 0, 0, 0, 0.6), mramp(0, 0, 34, 0, 1.0), mramp(34, 0, 34, 0, 1.5), mramp(34, 0, 0, 0, 1.0))
        if not args.quick: play("lift", lift_step, 60)

        cup = [0]
        def pour_step():
            d = 1 if cup[0] % 2 == 0 else -1
            mramp(0, 0, 0, d * 28, 1.2); t0 = time.time()
            while title().startswith("Turn your hand") and time.time() - t0 < 8: time.sleep(0.1)
            mramp(0, d * 28, 0, 0, 1.0); time.sleep(0.3); cup[0] += 1
        if not args.quick: play("pour", pour_step, 90)

        k = [0]
        def lock_step():
            if title().startswith("Dial"):
                dgt = [2, 7][k[0] % 2]; k[0] += 1
                setang(0, dgt / 9 * 2 * AMP - AMP); time.sleep(1.4)
            else: time.sleep(0.2)
        if not args.quick: play("lock", lock_step, 90)

        def maze_step():
            d = con.evaluate("(() => { const d = window.__mend.Game.inst.debug(); return { C: d.maze.C, R: d.maze.R, cells: d.maze.cells.map(c => [c.n,c.e,c.s,c.w]), x: d.ball.x, y: d.ball.y, vx: d.ball.vx, vy: d.ball.vy } })()")
            C, R = d["C"], d["R"]; start = (min(C - 1, int(d["x"])), min(R - 1, int(d["y"]))); goal = (C - 1, R - 1)
            prev = {start: None}; q = collections.deque([start])
            while q:
                x, y = q.popleft()
                if (x, y) == goal: break
                n, e, s_, w = d["cells"][y * C + x]
                for dx, dy, wall in [(0, -1, n), (1, 0, e), (0, 1, s_), (-1, 0, w)]:
                    nx, ny = x + dx, y + dy
                    if not wall and 0 <= nx < C and 0 <= ny < R and (nx, ny) not in prev:
                        prev[(nx, ny)] = (x, y); q.append((nx, ny))
            path = []; node = goal
            while node and node in prev: path.append(node); node = prev[node]
            path.reverse(); tgt = path[1] if len(path) > 1 else goal
            ax = max(-1, min(1, 1.6 * (tgt[0] + 0.5 - d["x"]) - 0.9 * d["vx"]))
            ay = max(-1, min(1, 1.6 * (tgt[1] + 0.5 - d["y"]) - 0.9 * d["vy"]))
            setang(-ay * AMP * 0.9, ax * AMP * 0.9); time.sleep(0.04)
        if not args.quick: play("maze", maze_step, 120)

        side = [1]
        def sort_step():
            if title().startswith("Where does"):
                mramp(0, 0, 0, side[0] * 28, 0.4); time.sleep(0.8); mramp(0, side[0] * 28, 0, 0, 0.4); side[0] = -side[0]
            time.sleep(0.15)
        if not args.quick: play("sort", sort_step, 60)

        def simon_step():
            if title().startswith("Move"):
                dd = con.evaluate("(() => { const x = window.__mend.Game.inst.debug(); return x.seq[x.step] })()")
                pr = {0: (26, 0), 1: (0, 26), 2: (-26, 0), 3: (0, -26)}[dd]
                mramp(0, 0, pr[0], pr[1], 0.35); time.sleep(0.25); mramp(pr[0], pr[1], 0, 0, 0.35); time.sleep(0.25)
            else: time.sleep(0.15)
        if not args.quick:
            play("simon", simon_step, 120)
            con.click("#home")

        if not ONLY:
            # ---- patient Today flow
            check(con.evaluate("window.__mend.data.sessions().length") == n_saved, "nothing played in the demo was saved")
            items = [{"exerciseId": g, "reps": 6, "level": 2, "durationS": None} for g in ("lift", "pour", "sort")]
            con.evaluate(f"window.__mend.data.resetDemo({{ todayItems: {json.dumps(items)} }}); window.__mend.data.savePatient({{ id: 'p_new', name: 'New P.', side: 'right', enabled: {{}} }}); window.__mend.data.setActivePatient('p_bhuvan'); RC.demoMode.clear(); RC.goHome()")
            check(con.get_attribute("#todayBar", "data-state") == "progress", "Today bar shows goals in progress")
            check(sorted(con.locator("#library .tile").evaluate_all("ts => ts.map(t => t.dataset.id)")) == ["lift", "pour", "sort"], "a patient sees only today's assigned exercises")
            check(con.locator("#library .tile[data-id='lift'] .part-tag").inner_text() == "Shoulder", "each exercise shows the body part it works")
            steps = {"lift": lift_step, "pour": pour_step, "sort": sort_step}
            for n, gid in enumerate(("lift", "pour", "sort")):
                con.click("#todayStart")
                if n == 0:
                    check("Set by your therapist" in con.inner_text("#sheet"), "assigned settings are shown as set by the therapist")
                check(con.inner_text("#pTitle") == con.evaluate(f"RC.exercise('{gid}').name"), f"Start opens the next assigned exercise ({gid})")
                run(gid, steps[gid], 90, f"assigned {gid} completes")
                if n == 0:
                    check(con.locator(".feel-btns button").count() == 4, "results ask how the exercise felt")
                    con.click(".feel-btns button[data-feel='hard']")
                    check(con.evaluate("window.__mend.data.sessions('p_bhuvan').at(-1).feel") == "hard", "the answer is saved with the session")
                    check(con.is_visible("#feelMsg"), "a reply follows the answer")
                con.click("#home")
                check(con.get_attribute(f"#todaySteps li:nth-child({n + 1})", "data-done") == "true", f"Today step {n + 1} ticks off")
            check(con.get_attribute("#todayBar", "data-state") == "done", "Today bar shows all done")
            check("That's today's plan, done." in con.inner_text("#todayBar"), "all-done message is shown")
            check("3" in con.inner_text("#myProgress"), "My progress shows today's sessions")
            con.click("#toMine")
            check(con.locator("#vMine .mine-cal .mine-day").count() == 30, "My progress page shows the 30-day plan day by day")
            check(con.locator("#vMine .mine-day[data-status='done']").count() >= 1, "done days are marked on the plan")
            check(con.locator("#mineList .mine-ex").count() >= 3, "My progress lists each exercise played")
            check(re.match(r"^\d+$", con.inner_text("#mineStreak b").strip()) is not None and int(con.inner_text("#mineStreak b")) >= 1, "streak counts today")
            con.click("#mineHome")
            check(con.is_visible("#todayBar"), "Back to today returns home")
            play("sort", sort_step, 60)
            con.click("#home")
            check(con.evaluate("window.__mend.data.sessions('p_bhuvan').at(-1).assigned") is False, "extra session after goals is recorded as extra")

            # ---- no plan, locked tiles
            con.evaluate("window.__mend.data.setActivePatient('p_new'); RC.goHome()")
            check(con.get_attribute("#todayBar", "data-state") == "none" and "No plan for today" in con.inner_text("#todayBar"), "patient without a plan sees 'No plan for today'")
            check(con.locator("#library .tile").count() == 0 and con.locator("#libSearch").count() == 0, "a patient without a plan has no exercises to open")
            con.evaluate("""RC.register({ id: "__locked", name: "Locked test", section: "trunk", safety: "standing", control: "guided",
                movement: "test", desc: "test", mount: "", source: "test", how: ["a", "b", "c"], make: () => null }); RC.patient.render()""")

            # ---- provider: patients and plan builder
            con.evaluate("(() => { const d = window.__mend.data; d.signIn({ role: 'provider', providerId: d.providers()[0].id }); RC.goHome(); })()")
            check(con.locator("#resetDemo").count() == 0, "the provider portal has no demo reset")
            for pid in ("p_bhuvan", "p_argye", "p_new"):
                con.click(f"#pvSignups .pv-approve[data-id='{pid}']")
            check(con.locator("#pvPatients .pt").count() == 3 and con.locator("#pvSignups").count() == 0, "the provider approves each sign-up onto their list")
            con.fill("#pvSearch", "bhu")
            check(con.locator("#pvPatients .pt").count() == 1 and "Bhuvan" in con.inner_text("#pvPatients"), "the patient search filters the list")
            con.fill("#pvSearch", "zzz")
            check("No patient matches" in con.inner_text("#pvPatients"), "a search with no match says so")
            con.fill("#pvSearch", "")
            n_pts = con.locator("#pvPatients .pt").count()
            con.click("#pvAddPatient"); con.fill("#pvNewName", "Tom B."); con.click("#pvNewSave")
            check(con.locator("#pvPatients .pt").count() == n_pts + 1, "provider can add a patient")
            con.click("#pvPatients .pt[data-id='p_new']")
            today = con.evaluate("RC.plan.dateKey(new Date())")
            con.fill("#pvStart", today); con.dispatch_event("#pvStart", "change")
            check(con.locator(".calday").count() == 30, "a 30-day calendar appears once a start date is set")
            con.click(".calday[data-day='0']")
            con.fill("#pvPickQ", "Lantern"); con.click(".pick[data-id='lift']")
            con.select_option(".item[data-index='0'] select[name=reps]", "6")
            con.select_option(".item[data-index='0'] select[name=level]", "1")
            con.fill("#pvPickQ", ""); con.click(".pick[data-id='sort']")
            con.fill("#pvPickQ", "Locked"); con.click(".pick[data-id='__locked']")
            check(con.is_visible("#pvSafety"), "picking a safety-flagged exercise asks for confirmation")
            con.click("#pvSafetyNo")
            check(con.locator(".item").count() == 2, "declining the safety confirmation adds nothing")
            con.click(".calday[data-day='1']"); con.check("#pvRest")
            con.click("#pvCopyWeek")
            check(con.locator(".calday[data-day='7'] .chip").count() == 2, "copy week 1 repeats day 1's exercises on day 8")
            check("Rest" in con.inner_text(".calday[data-day='8']"), "copy week 1 repeats the rest day")
            check(con.evaluate("window.__mend.data.plan('p_new').days[0].items[0].reps") == 6, "plan edits are saved")
            # ---- provider: progress and export
            con.click("#pvPatients .pt[data-id='p_bhuvan']"); con.click("#pvTabProgress")
            check(re.match(r"^\d+/\d+$", con.inner_text("#pvKpiDays").strip()) is not None, "progress shows assigned days done as N/M")
            strip = [con.get_attribute(f".strip span:nth-child({i + 1})", "data-status") for i in range(con.locator(".strip span").count())]
            check(len(strip) == 30 and "missed" in strip and "partly" in strip, "adherence strip has 30 days including missed and partly done")
            check(con.inner_text("#pvSessions tbody tr:first-child td.kind") in ("Assigned", "Extra", "Before plan"), "sessions are tagged Assigned or Extra")
            with con.expect_download() as dl_info:
                con.click("#pvExportCsv")
            dl = dl_info.value
            first_line = open(dl.path(), encoding="utf-8").readline()
            check(dl.suggested_filename.startswith("reconnect-bhuvan") and first_line.startswith("at,id,name"), f"CSV export downloads ({dl.suggested_filename})")
            import csv as _csv
            cells = [c for row in _csv.reader(open(dl.path(), encoding="utf-8")) for c in row]
            check(not any(c[:1] in "=+-@" for c in cells if c), "CSV cells never start with a formula character")
            con.evaluate("(() => { const d = window.__mend.data, pl = d.plan('p_bhuvan'), i = RC.plan.dayIndex(pl, RC.plan.dateKey(new Date())); pl.days[i].items = pl.days[i].items.filter(x => x.exerciseId !== 'lift'); d.savePlan(pl); })()")
            con.click("#pvTabPlan"); con.click("#pvTabProgress")
            lift_row = con.locator("#pvSessions tbody tr", has_text="Lantern Lift").first
            check(lift_row.locator("td.kind").inner_text() == "Extra", "removing a done item from today's plan re-tags its session as Extra")
            check(con.locator("#pvPrint").count() == 1, "print report button is present")
            check(con.locator("#pvSessions thead th", has_text="Felt").count() == 1, "provider sessions show how each felt")
            check(con.locator("#pvPatients .pt[data-id='p_argye'] .pt-hurt").count() == 1, "a patient who reported pain is flagged in the list")
            con.click("#pvPatients .pt[data-id='p_argye']")
            check(con.is_visible("#pvHurt") and "reported pain" in con.inner_text("#pvHurt"), "the pain report is shown at the top of the patient")
            con.click("#pvTabPlan")
            con.evaluate("window.__mend.data.setActivePatient('p_new'); RC.goHome()")
            check(con.locator("#todaySteps li").count() == 2, "patient sees the provider's plan in the Today bar")
            con.evaluate("(() => { const d = window.__mend.data, pl = d.plan('p_new'); pl.days[0].items.unshift({ exerciseId: '__locked', reps: null, level: 1, durationS: null }); d.savePlan(pl); RC.patient.render(); })()")
            check("Locked test" not in con.inner_text("#todayStart"), "Today bar skips a standing exercise the provider has switched off")
            check(con.get_attribute(".tile[data-id='__locked']", "aria-disabled") == "true", "an assigned standing exercise that is switched off is shown but disabled")
            con.click(".tile[data-id='__locked']", force=True)
            check(not con.is_visible("#vPlay"), "and it does not open")
            check(con.locator(".tile[data-id='pour']").count() == 0, "exercises that aren't assigned today aren't shown")
            con.evaluate("(() => { const d = window.__mend.data, pl = d.plan('p_new'); pl.days[0].items.shift(); d.savePlan(pl); RC.patient.render(); })()")

        # ---- exercise families: every tile opens, and one per family plays to the end
        con.evaluate("(() => { const d = window.__mend.data, p = d.patients().find(x => x.id === 'p_new'); p.enabled = Object.fromEntries(RC.EXERCISES.filter(x => x.safety).map(x => [x.id, true])); d.savePatient(p); d.signOut(); RC.demoMode.start(); })()")
        dbg = lambda: con.evaluate("window.__mend.Game.inst.debug()")

        def stage_click(x, y):
            bx = con.locator("#stageWrap").bounding_box()
            con.mouse.click(bx["x"] + x, bx["y"] + y)

        def center(r):
            return r["x"] + r["w"] / 2, r["y"] + r["h"] / 2

        def tile_opens(gid):
            if con.is_visible("#btnBack"):
                con.click("#btnBack")
            con.click(f".tile[data-id='{gid}']")
            con.click("#goStart")
            time.sleep(1.5)
            t, st = title(), state()
            con.evaluate("window.__mend.Game.finishNow()")
            check(bool(t) and st == "play", f"{gid} opens and runs ({t})")

        def family(name, rep_id, rep_step, limit=120):
            """Every exercise registered in this section opens and runs; rep_id plays to the end."""
            if args.no_families or (ONLY and name not in ONLY):
                return
            for gid in con.evaluate(f"RC.EXERCISES.filter(d => d.section === '{name}' && !d.id.startsWith('__')).map(d => d.id)"):
                tile_opens(gid)
            play(rep_id, rep_step, limit)
            con.click("#home")

        def sideraise_step():
            mramp(0, 0, 0, 0, 0.5); mramp(0, 0, 0, 34, 0.9); mramp(0, 34, 0, 34, 1.4); mramp(0, 34, 0, 0, 0.9)
        family("arm", "sideraise", sideraise_step, 90)

        def wristbend_step():
            mramp(0, 0, 0, 0, 0.4); mramp(0, 0, 34, 0, 0.6); mramp(34, 0, 34, 0, 0.6); mramp(34, 0, -24, 0, 0.9); mramp(-24, 0, -24, 0, 0.6); mramp(-24, 0, 0, 0, 0.5)
        family("wrist", "wristbend", wristbend_step, 90)

        def tap_step():
            d = dbg()
            if d.get("rects") and d.get("lit") is not None and d["lit"] < len(d["rects"]):
                stage_click(*center(d["rects"][d["lit"]]))
            time.sleep(0.08)
        family("hand", "tap", tap_step, 60)

        def lean_step():
            d = dbg()
            p_, r_ = {"left": (0, -30), "right": (0, 30), "forward": (30, 0)}[d["dir"]]
            mramp(0, 0, p_, r_, 0.5); mramp(p_, r_, p_, r_, 2.4); mramp(p_, r_, 0, 0, 0.5); time.sleep(0.3)
        family("trunk", "lean", lean_step, 90)

        def mirror_step():
            con.keyboard.press("Space"); time.sleep(0.5)
        family("sessions", "mirror", mirror_step, 30)

        def cancel_step():
            d = dbg()
            left = [t for t in d["targets"] if not t["found"]]
            if left:
                stage_click(left[0]["x"], left[0]["y"])
            else:
                stage_click(*center(d["finish"]))
            time.sleep(0.12)
        family("scanning", "cancel", cancel_step, 90)

        def quick_step():
            d = dbg()
            if d["shown"]:
                stage_click(*center(d["rect"]))
            time.sleep(0.08)
        family("attention", "quick", quick_step, 90)

        def pairs_step():
            d = dbg()
            if d["busy"]:
                time.sleep(0.2); return
            left = [c for c in d["cards"] if not c["matched"]]
            if not left:
                time.sleep(0.2); return
            a = left[0]; b_ = next(c for c in left[1:] if c["sym"] == a["sym"])
            stage_click(*center(a)); time.sleep(0.15); stage_click(*center(b_)); time.sleep(0.4)
        family("memory", "pairs", pairs_step, 90)

        hanoi_moves = []
        def tower_step():
            d = dbg()
            if not hanoi_moves:
                def solve(n, a, c, b_):
                    if n:
                        solve(n - 1, a, b_, c); hanoi_moves.append((a, c)); solve(n - 1, b_, c, a)
                solve(d["n"], 0, 2, 1)
            if d["moves"] >= len(hanoi_moves):
                time.sleep(0.2); return
            a, c = hanoi_moves[d["moves"]]
            stage_click(*center(d["rects"][a])); time.sleep(0.12); stage_click(*center(d["rects"][c])); time.sleep(0.15)
        family("reasoning", "tower", tower_step, 90)

        def nameit_step():
            d = dbg()
            if not d["fb"] and d["rects"]:
                stage_click(*center(d["rects"][d["answer"]]))
            time.sleep(0.25)
        family("language", "nameit", nameit_step, 90)

        if not ONLY:
            con.evaluate("window.__mend.data.setActivePatient('p_new'); RC.demoMode.clear(); RC.goHome()")
            con.click("#toLog")
            check(con.locator("#logBody tbody tr").count() == con.evaluate("window.__mend.data.sessions(window.__mend.data.activePatientId()).length"), "session log lists only the signed-in patient's sessions")

    # ---- About page: every program listed, rows mapped to the exercises that now exist
    if con.is_visible("#btnBack"):
        con.click("#btnBack")
    con.evaluate("window.__mend.data.setActivePatient('p_new'); RC.goHome()"); con.click("#tabAbout")
    n_sys = con.locator("#evgrid .sys").count()
    tags = set(con.locator("#evgrid td.inmend .tag").all_inner_texts())
    names = set(con.evaluate("RC.EXERCISES.map(d => d.name)"))
    expect = {"Dial a Number", "Finger Tap", "Grip & Release", "Trunk Twist", "Seated March", "Ankle Pumps", 
              "Finger Curls", "Thumb Touches", "Cancel It", "Name It", "Sit to Stand", "Balance Hold", "Mirror Therapy", "Number Span", "Spell It"}
    check(n_sys >= 13, f"About page lists {n_sys} programs (13 or more)")
    check(tags <= names and expect <= tags, "About rows point at real exercises, including the new ones" + ("" if expect <= tags else f" (missing {sorted(expect - tags)})"))
    con.click("#tabHome")

    # ---- midnight rollover (Review Focus 1)
    night = b.new_context(viewport={"width": 1366, "height": 900})
    night.add_init_script(init)
    pg = night.new_page()
    pg.on("pageerror", lambda e: errors.append("night: " + str(e)))
    pg.clock.install(time=datetime.datetime(2026, 10, 20, 23, 59, 30))
    pg.goto(base + "app.html")
    pg.evaluate("window.__mend.data.resetDemo(); window.__mend.data.setActivePatient('p_bhuvan'); RC.goHome()")
    before = pg.inner_text("#todayDay")
    pg.clock.run_for(61000)
    pg.wait_for_timeout(100)
    check(pg.inner_text("#todayDay") != before, f"Today bar rolls over at midnight without reload ({before} -> {pg.inner_text('#todayDay')})")

    b.close()

check(not errors, "no JavaScript errors" + ("" if not errors else ": " + "; ".join(errors[:5])))
print("\nALL CHECKS PASSED" if not failures else f"\n{len(failures)} CHECK(S) FAILED")
sys.exit(1 if failures else 0)
