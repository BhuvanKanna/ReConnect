"""The site on a phone by itself (Dec 2026): layout at phone sizes, touch, and the phone's camera settings.

Opens the site in headless Chromium as a phone (touch, small screen) upright and on its side, and once as a
computer to check that nothing changed there. No real camera: Camera.start is replaced by a stand-in that
records the settings it was asked for (tests/handcam_test.py and tests/camgames_test.py cover tracking).

    python tests/phone_test.py          # exit code 0 means every check passed
"""
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
failures = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.daemon_threads = True
socketserver.ThreadingTCPServer.request_queue_size = 64
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://localhost:{srv.server_address[1]}/"

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
# Local mode, and a stand-in camera that records what it was asked for.
INIT = """
window.MEND_API_URL = "";
document.addEventListener("DOMContentLoaded", () => setTimeout(() => {
  if (!window.RC || !RC.Camera) return;
  window.__camOpts = [];
  RC.Camera.start = async (o) => { window.__camOpts.push(Object.assign({}, o, { video: null, canvas: null })); RC.Camera.running = true; RC.Camera.opts = o; };
  RC.Camera.stop = async () => { RC.Camera.running = false; };
}, 0));
"""
WIDE = "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"


def phone(b, w, h):
    ctx = b.new_context(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True, user_agent=IPHONE)
    ctx.add_init_script(INIT)
    return ctx


def open_ex(pg, gid):
    pg.evaluate(f"RC.openActivity(RC.exercise('{gid}'))")
    pg.wait_for_selector("#goStart")


errors = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])

    # ---------------------------------------------------------------- a phone held upright
    ctx = phone(b, 390, 664)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(base)
    check(pg.evaluate(WIDE) == 0, "home page: nothing wider than the phone")
    check(pg.evaluate("!!document.querySelector('link[rel=manifest]')"), "home page links the app manifest (Add to Home Screen)")
    man = json.loads(open(os.path.join(ROOT, "manifest.webmanifest")).read())
    check(man["start_url"] == "app.html" and all(os.path.exists(os.path.join(ROOT, i["src"])) for i in man["icons"]), "the manifest opens the app and its icons exist")
    pg.goto(base + "app.html")
    dev = pg.evaluate("RC.device")
    check(dev["touch"] and dev["phone"] and dev["here"] == "this phone", "a phone is recognised as a phone")
    check(pg.evaluate("document.documentElement.classList.contains('phone')"), "the page is marked as on a phone")
    check(pg.evaluate(WIDE) == 0, "sign-in screen: nothing wider than the phone")
    pg.click("#loginAsPatient"); pg.click("[data-step='patientNew']"); pg.fill("#lpName", "Pat Q."); pg.click("#loginPatientNew button[type=submit]")
    pg.wait_for_selector("#vPatient:not([hidden])")
    check(pg.evaluate(WIDE) == 0, "patient home: nothing wider than the phone")
    tabs = pg.evaluate("[...document.querySelectorAll('nav.tabs button')].map(b => Math.round(b.getBoundingClientRect().height))")
    check(max(tabs) <= 52, f"patient tabs stay on one line ({tabs})")
    pg.click("#tabMine")
    check(pg.evaluate(WIDE) == 0 and "this phone" in pg.inner_text("#vMine"), "My progress fits and says where it is saved")
    pg.click("#tabHome")

    # a movement exercise: where to put the phone, Start in reach, then the stage fills the screen
    open_ex(pg, "lift")
    check("Where to put your phone" in pg.inner_text("#sheet"), "a camera exercise says where to put the phone")
    check("Video stays on this phone" in pg.inner_text("#sheet"), "the setup sheet says the video stays on this phone")
    check(not pg.is_visible(".top"), "the page header steps aside while an exercise is open")
    r = pg.evaluate("document.getElementById('goStart').getBoundingClientRect().toJSON()")
    check(r["bottom"] <= 664 and r["top"] > 0, "Start is on screen without scrolling the setup sheet")
    check(r["height"] >= 52, "Start is a big target")
    pg.tap("#goStart"); pg.wait_for_timeout(800)
    st = pg.evaluate("document.getElementById('stageWrap').getBoundingClientRect().toJSON()")
    check(st["bottom"] <= 664 + 1 and st["bottom"] >= 664 - 20 and st["height"] > 380, f"the stage fills the rest of the screen ({round(st['top'])}-{round(st['bottom'])})")
    check(pg.evaluate("document.documentElement.scrollHeight") <= 664 + 1, "the exercise screen doesn't scroll")
    gw = pg.evaluate("(() => { const g = document.querySelector('.gauges'); return [g.scrollWidth, g.clientWidth]; })()")
    check(gw[0] <= gw[1] + 2, f"the readouts fit one row ({gw})")
    opts = pg.evaluate("window.__camOpts[0] || null")
    check(opts and opts["model"] == "full" and opts["rtm"] is False and opts["width"] == 640 and opts["maxHz"] == 15,
          f"the phone's camera runs the lighter setup ({opts and {k: opts.get(k) for k in ('model', 'rtm', 'width', 'height', 'maxHz')}})")
    try:
        pg.wait_for_function("document.getElementById('camPip').classList.contains('finding')", timeout=3000); finding = True
    except Exception:
        finding = False
    check(finding, "the camera window is big while it can't see the patient")
    pg.evaluate("RC.goHome()")

    # touch: a tap and a drag reach the games, and the game is laid out at the stage's playing size
    open_ex(pg, "tap"); pg.tap("#goStart"); pg.wait_for_timeout(500)
    bx = pg.locator("#stage").bounding_box()
    for fy in (0.6, 0.7, 0.8):
        pg.touchscreen.tap(bx["x"] + bx["width"] * 0.5, bx["y"] + bx["height"] * fy); pg.wait_for_timeout(150)
    check("0 taps" not in pg.evaluate("RC.Game.inst.status().text"), "taps on the screen count in Finger Tap")
    pg.evaluate("RC.goHome()")
    open_ex(pg, "pinch"); pg.tap("#goStart"); pg.wait_for_timeout(600)
    dbg = pg.evaluate("RC.Game.inst.debug()"); bx = pg.locator("#stage").bounding_box()
    check(all(0 < it["y"] < bx["height"] and 0 < it["x"] < bx["width"] for it in dbg["items"]), "Pinch & Place puts every item on the stage")
    cdp = ctx.new_cdp_session(pg)
    it, box = dbg["items"][0], dbg["box"]
    x0, y0, x1, y1 = bx["x"] + it["x"], bx["y"] + it["y"], bx["x"] + box["x"] + box["w"] / 2, bx["y"] + box["y"] + box["h"] / 2
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
    for k in range(1, 13):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * k / 12, "y": y0 + (y1 - y0) * k / 12}]}); pg.wait_for_timeout(16)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(300)
    check(pg.evaluate("RC.Game.inst.status().text").startswith("1 of"), "a finger drags an item into the box")
    pg.evaluate("RC.goHome()")

    # eye movement exercises are scored by taps on a phone
    open_ex(pg, "saccades"); pg.tap("#goStart"); pg.wait_for_timeout(400)
    check("bigger screen" in pg.evaluate("RC.Game.inst.status().text"), "Quick Looks says a phone screen is too small for eye tracking")
    pg.evaluate("RC.goHome()")

    # games that used to run off a narrow screen
    for gid in ("mirror", "putty", "shopping", "errands"):
        open_ex(pg, gid); pg.tap("#goStart"); pg.wait_for_timeout(400)
        check(pg.evaluate(WIDE) == 0, f"{gid}: plays without anything wider than the phone")
        pg.evaluate("RC.goHome()")
    ctx.close()

    # ---------------------------------------------------------------- a phone on its side
    ctx = phone(b, 844, 340)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(base + "app.html#demo"); pg.wait_for_selector("#library .tile")
    open_ex(pg, "lift"); pg.tap("#goStart"); pg.wait_for_timeout(600)
    head = pg.evaluate("document.querySelector('.playhead').getBoundingClientRect().height")
    st = pg.evaluate("document.getElementById('stageWrap').getBoundingClientRect().toJSON()")
    check(head <= 56, f"on its side the play header is one row ({round(head)} px)")
    check(st["bottom"] <= 341 and st["height"] >= 250, f"on its side the stage keeps most of the height ({round(st['height'])} px)")
    pg.wait_for_timeout(400)
    check(not pg.is_visible(".turnhint"), "a camera exercise plays with the phone on its side")
    pg.evaluate("RC.goHome()")
    open_ex(pg, "tap"); pg.tap("#goStart"); pg.wait_for_timeout(700)
    t0 = pg.evaluate("RC.Game.inst.status().text")
    check(pg.is_visible(".turnhint") and pg.evaluate("RC.Game.held") is True, "a touch game on a phone on its side asks for the phone upright")
    pg.wait_for_timeout(1200)
    check(pg.evaluate("RC.Game.inst.status().text") == t0, "the touch game waits (its clock stops) until then")
    pg.set_viewport_size({"width": 390, "height": 664}); pg.wait_for_timeout(700)
    check(not pg.is_visible(".turnhint") and not pg.evaluate("RC.Game.held"), "turned upright, the game goes on")
    ctx.close()

    # ---------------------------------------------------------------- a computer: unchanged
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    ctx.add_init_script(INIT)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(base + "app.html#demo"); pg.wait_for_selector("#library .tile")
    check(not pg.evaluate("RC.device.touch") and pg.evaluate("document.documentElement.className") == "", "a computer is not treated as a phone")
    open_ex(pg, "lift")
    check("Where to put your" not in pg.inner_text("#sheet") and "this computer" in pg.inner_text("#sheet"), "a computer's setup sheet is as before")
    pg.click("#goStart"); pg.wait_for_timeout(500)
    check(pg.is_visible(".top") and pg.inner_text("#btnSound") == "Sound on", "a computer keeps its header and worded buttons")
    opts = pg.evaluate("window.__camOpts[0] || null")
    check(opts and opts["model"] == "heavy" and "rtm" not in opts and "width" not in opts, "a computer's camera keeps its full setup")
    ctx.close()
    b.close()

check(not errors, "no page errors" + (": " + "; ".join(errors[:3]) if errors else ""))
print(f"\n{len(failures)} failed" if failures else "\nAll phone checks passed")
sys.exit(1 if failures else 0)
