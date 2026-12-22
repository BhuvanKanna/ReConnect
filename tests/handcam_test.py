"""Hand camera plumbing, in a real browser with Chromium's fake camera (a moving test pattern, so no hand is found):
- a grasp exercise starts the hand tracker alone (no body model), its worker loads the model and answers every frame
- the game says to show the hand and waits; Done (Space) still counts reps and finishes the session
- a wrist exercise restarts the camera with the body model and the hand tracker together
- nothing throws

Usage:
    pip install playwright && python -m playwright install chromium
    python tests/handcam_test.py
"""
import os, sys, functools, http.server, socketserver, threading
from playwright.sync_api import sync_playwright

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(ok, name):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = b.new_context(viewport={"width": 1200, "height": 760}, permissions=["camera"])
    pg = ctx.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/app.html"); pg.wait_for_timeout(800)
    pg.evaluate("localStorage.clear(); RC.demoMode.start()")

    def open_ex(ex):
        pg.evaluate(f"RC.openActivity(RC.exercise('{ex}'))"); pg.wait_for_selector("#goStart"); pg.click("#goStart")

    check(pg.evaluate("RC.EXERCISES.some(d => d.id === 'tripod') && RC.EXERCISES.findIndex(d => d.id === 'tripod') === RC.EXERCISES.findIndex(d => d.id === 'keypinch') + 1"), "Tripod Pinch is in the library, right after Key Pinch")
    check(pg.evaluate("['grip','tippinch','keypinch','tripod'].every(id => RC.exercise(id).camera && RC.exercise(id).camHand)"), "the grasp and pinch exercises are played with the camera")

    open_ex("grip")
    pg.wait_for_function("RC.Camera.running && RC.Camera.hand !== null", timeout=60000)
    check(pg.evaluate("RC.Camera.opts.pose === false && RC.Camera.opts.hands === true"), "Grip & Release runs the hand tracker without the body model")
    # headless Chromium draws the GPU in software: a few readings a second at best here, about 20 on a laptop
    # (the "; 0": Playwright calls a function that a script returns, and onHand returns the one that unsubscribes)
    pg.evaluate("window.__n = 0; RC.Camera.onHand(() => window.__n++); 0"); pg.wait_for_timeout(6000)
    n = pg.evaluate("window.__n")
    check(n >= 3, f"hand readings keep coming ({n} in 6 s)")
    check(pg.evaluate("!!window.__mend.Game.camLost"), "with no hand in view the game waits")
    check("hand" in pg.inner_text("#banner").lower(), "the banner asks to see the hand: " + pg.inner_text("#banner").replace("\n", " · "))
    goal = pg.evaluate("window.__mend.Game.inst.goal()")
    for _ in range(goal):
        pg.keyboard.press("Space"); pg.wait_for_timeout(420)
    pg.wait_for_timeout(800)
    check(pg.evaluate("window.__mend.Game.state") == "results", "Done (Space) still counts reps and finishes the session")
    pg.click("#btnBack"); pg.wait_for_timeout(500)

    open_ex("wristbend")
    pg.wait_for_function("RC.Camera.running && RC.Camera.opts.pose !== false", timeout=60000)
    pg.wait_for_function("RC.Camera.hand !== null", timeout=30000)
    check(pg.evaluate("RC.Camera.opts.hands === true && RC.Camera.opts.rtm === false"), "Wrist Bend restarts the camera with the body model and the hand tracker")
    pg.click("#btnBack"); pg.wait_for_timeout(500)

    # forearm rotation from the thumb: hand tracker only; a made-up thumbs-up hand turned 40 degrees palm-up reads -40
    open_ex("key")
    pg.wait_for_function("RC.Camera.running && RC.Camera._handWorker && RC.Camera.opts.pose === false", timeout=60000)
    check(True, "Turn the Key runs the hand tracker without the body model")
    pg.evaluate("""(() => {
      RC.Camera._handWorker.onmessage = null;
      const P = (x, y, z) => ({ x, y, z, v: 1 });
      window.__thumb = (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), W = [];
        const pts = { 0: [0, 0, 0], 9: [0, 0, 0.09], 5: [0.02, 0, 0.085], 13: [-0.018, 0, 0.085], 17: [-0.035, 0, 0.075], 1: [0.03, 0.01, 0.02], 2: [0.045, 0.012, 0.04], 3: [0.065, 0.012, 0.045], 4: [0.085, 0.012, 0.05] };
        for (let i = 0; i < 21; i++) { const [u, w, al] = pts[i] || [0, -0.02, 0.07]; W[i] = P(u * s + w * c, -(u * c) + w * s, -al); }
        return { world: W, lm: W.map((p) => ({ x: 0.5 + p.x * 2, y: 0.5 + p.y * 2, z: p.z, v: 1 })), label: "Right", score: 1 }; };
      window.__deg = 0; clearInterval(window.__feed);
      window.__feed = setInterval(() => { RC.Camera.hand = { t: performance.now() / 1000, hands: [__thumb(window.__deg)] }; RC.Camera.handListeners.forEach((f) => f(RC.Camera.hand)); }, 50);
    })()""")
    pg.wait_for_timeout(1500); pg.evaluate("window.__deg = -40"); pg.wait_for_timeout(800)
    v = pg.evaluate("RC.CamTrack.input(RC.exercise('key')).value")
    check(abs(v + 40) < 3, f"turning the thumbs-up hand 40 degrees palm-up reads {v:.1f}")
    pg.evaluate("clearInterval(window.__feed)")
    pg.click("#btnBack"); pg.wait_for_timeout(500)

    open_ex("lift")
    pg.wait_for_function("RC.Camera.running && !RC.Camera.opts.hands", timeout=60000)
    check(True, "Lantern Lift runs the body model only")
    check(not errs, "no page errors" + (": " + "; ".join(errs[:3]) if errs else ""))
    b.close()
print(f"\n{len(fails)} failed" if fails else "\nall passed")
sys.exit(1 if fails else 0)
