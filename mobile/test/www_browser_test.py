"""The app's files (mobile/www) in a real browser, as a phone: the page loads under the app's
Content-Security-Policy, every script runs, the accounts server is api.reconnectrehab.app, and the camera
exercises start their trackers (workers, WebAssembly, models) with Chromium's fake camera. It runs in
GitHub Actions (.github/workflows/mobile-apps.yml) with the runner's own Chrome. Native parts (Keychain,
text-to-speech, keep-awake) are covered by test/build.test.mjs; a real phone is the last check.

Usage (from mobile/, after `npm run build`):
    pip install playwright
    python test/www_browser_test.py            # uses Playwright's Chromium
    CHROME_CHANNEL=chrome python test/www_browser_test.py   # or the installed Google Chrome
"""
import os, sys, functools, http.server, socketserver, threading
from playwright.sync_api import sync_playwright

WWW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "www")
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.ThreadingTCPServer.daemon_threads = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=WWW))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://localhost:{srv.server_address[1]}/"

fails = []
def check(ok, name):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok: fails.append(name)

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
CSP_SPY = "window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));"

with sync_playwright() as p:
    kw = {"channel": os.environ["CHROME_CHANNEL"]} if os.environ.get("CHROME_CHANNEL") else {}
    b = p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
                                "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **kw)
    ctx = b.new_context(viewport={"width": 390, "height": 760}, is_mobile=True, has_touch=True, user_agent=IPHONE, permissions=["camera"])
    ctx.add_init_script(CSP_SPY)
    api = []
    ctx.route("https://api.reconnectrehab.app/**", lambda r: (api.append(r.request.url), r.abort()))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))

    pg.goto(base)  # index.html sends the app straight to app.html
    pg.wait_for_url("**/app.html", timeout=10000)
    pg.wait_for_function("window.RC && RC.cloud && RC.demoMode && RC.Camera", timeout=20000)
    check(pg.evaluate("document.querySelectorAll('script[src]').length") >= 70, "all the app's scripts loaded through native/boot.js")
    check(pg.evaluate("RC.cloud.on && RC.cloud.base") == "https://api.reconnectrehab.app", "accounts go to https://api.reconnectrehab.app")
    check("Sign in to ReConnect" in pg.inner_text("body"), "the sign-in screen shows")
    check(pg.evaluate("RC.device.touch && RC.device.app === ''"), "a phone (touch) in a plain browser: no app wording")
    check(pg.evaluate("localStorage.getItem('mend.cam.model')") == '"full"', "phones default to the lighter pose model")

    pg.evaluate("localStorage.removeItem('mend.token'); RC.demoMode.start()")
    pg.wait_for_timeout(500)

    def run(ex, ready, what):
        pg.evaluate(f"RC.openActivity(RC.exercise('{ex}'))")
        pg.wait_for_selector("#goStart")
        pg.tap("#goStart")
        try:
            pg.wait_for_function(ready, timeout=90000)
            check(True, what)
        except Exception as e:
            check(False, f"{what}: {str(e)[:200]}")
        pg.wait_for_timeout(1500)
        pg.click("#btnBack"); pg.wait_for_timeout(600)

    run("grip", "RC.Camera.running && RC.Camera.hand !== null", "Grip & Release: hand tracker worker and model start under the app's policy")
    run("lift", "RC.Camera.running && RC.Camera.model === 'full' && RC.Camera.mode === 'worker'", "Lantern Lift: body tracker starts with the full model (the heavy one isn't in the app)")
    csp = pg.evaluate("window.__csp")
    check(not csp, "no Content-Security-Policy violations" + (f": {csp[:5]}" if csp else ""))
    bad = [e for e in errs if "api.reconnectrehab.app" not in e and "ERR_FAILED" not in e]
    check(not bad, "no script errors" + (f": {bad[:5]}" if bad else ""))
    b.close()

srv.shutdown()
print(f"\n{len(fails)} failed" if fails else "\nall passed")
sys.exit(1 if fails else 0)
