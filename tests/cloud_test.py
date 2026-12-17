"""Accounts server end to end: the same accounts and data on different devices, facilities and their
join codes, and "Continue with Google".

Each browser context is a separate device (its own storage). Starts its own `wrangler dev` (port 8789)
with a test Google signing key, and makes two facilities in the local database:

    cd relay && npx wrangler d1 migrations apply reconnect --local
    python tests/cloud_test.py

Google's sign-in script is replaced by a stand-in button that hands the page an ID token signed with the
test key, so everything after Google's popup (the server's checks, the "Almost done" step) is real.
"""
import argparse, base64, http.server, json, os, re, subprocess, sys, threading, time, urllib.request
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from playwright.sync_api import sync_playwright

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
relay = os.path.join(root, "relay")
wrangler = os.path.join(relay, "node_modules", "wrangler", "bin", "wrangler.js")
ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, default=8789)
args = ap.parse_args()
args.api = f"http://127.0.0.1:{args.port}"
CLIENT = "test-client.apps.googleusercontent.com"

# a test key standing in for Google's
gkey = rsa.generate_private_key(public_exponent=65537, key_size=2048)
b64u = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
num = lambda n: b64u(n.to_bytes((n.bit_length() + 7) // 8, "big"))
pub = gkey.public_key().public_numbers()
jwks = {"keys": [{"kty": "RSA", "n": num(pub.n), "e": num(pub.e), "kid": "test-kid", "alg": "RS256", "use": "sig"}]}
def id_token(claims):
    now = int(time.time())
    body = dict({"iss": "https://accounts.google.com", "aud": CLIENT, "iat": now, "exp": now + 3600, "email_verified": True}, **claims)
    head = b64u(json.dumps({"alg": "RS256", "kid": "test-kid", "typ": "JWT"}).encode()) + "." + b64u(json.dumps(body).encode())
    return head + "." + b64u(gkey.sign(head.encode(), padding.PKCS1v15(), hashes.SHA256()))

def facility(name):
    out = subprocess.run(["node", "scripts/facility.mjs", "add", name, "--local"], cwd=relay, capture_output=True, text=True, check=True).stdout
    return re.search(r"join code: (\S+)", out).group(1)
CODE_A, CODE_B = facility("Cloud Test Clinic"), facility("Other Test Clinic")

dev = subprocess.Popen(["node", wrangler, "dev", "--port", str(args.port), "--var", "GOOGLE_CLIENT_ID:" + CLIENT, "--var", "GOOGLE_JWKS:" + json.dumps(jwks)],
                       cwd=relay, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for i in range(120):
    try:
        urllib.request.urlopen(args.api + "/api/health", timeout=2).read(); break
    except Exception:
        time.sleep(0.5)
else:
    dev.kill(); sys.exit("wrangler dev did not start")

GSI_STUB = """window.google = { accounts: { id: {
  initialize(o) { window.__gsi = o; },
  renderButton(el) { const b = document.createElement('button'); b.type = 'button'; b.id = 'gStub'; b.textContent = 'Continue with Google';
    b.onclick = () => window.__gsi.callback({ credential: window.__gToken }); el.appendChild(b); } } } };"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=root, **k)
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_address[1]}/"

failures, errors = [], []
def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg, flush=True)
    if not cond: failures.append(msg)

stamp = str(int(time.time()))
EMAIL, PW = f"dr{stamp}@example.org", "provider-pass-1"
USER, UPW = f"pat{stamp}", "secret12"

with sync_playwright() as p:
    b = p.chromium.launch()
    def device(name):
        ctx = b.new_context(viewport={"width": 1280, "height": 860})
        ctx.add_init_script("window.MEND_API_URL = " + json.dumps(args.api) + "; window.MEND_RELAY_URL = ''; window.MEND_GOOGLE_CLIENT_ID = " + json.dumps(CLIENT) + ";")
        ctx.route("https://accounts.google.com/gsi/client", lambda route: route.fulfill(status=200, content_type="text/javascript", body=GSI_STUB))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
        pg.goto(base)
        pg.wait_for_selector("#vLogin:not([hidden])")
        return ctx, pg
    def flush(pg): pg.evaluate("RC.cloud.flush()")
    def refresh(pg): pg.evaluate("RC.cloud.refresh()")

    # ---- laptop 1: a provider signs up
    _, pa = device("provider laptop 1")
    check("any computer" in pa.inner_text("#login"), "cloud mode says accounts work on any computer")
    pa.click("#loginAsProvider"); pa.click("[data-step='providerNew']")
    check(pa.locator("#gBtn #gStub").count() == 1, "provider sign-up offers Continue with Google")
    pa.fill("#lnName", "Dr. Cloud"); pa.fill("#lnEmail", EMAIL); pa.fill("#lnPass", PW)
    pa.click("#loginProviderNew button[type=submit]")
    check(pa.is_visible("#loginProviderNew") and pa.evaluate("!document.getElementById('lfCode').validity.valid"), "sign-up won't go without the facility code")
    pa.fill("#lfCode", CODE_A.lower())
    pa.wait_for_selector("#lfName.ok")
    check("Cloud Test Clinic" in pa.inner_text("#lfName"), "typing the code shows which facility it joins")
    pa.click("#loginProviderNew button[type=submit]")
    pa.wait_for_selector("#vProvider:not([hidden])")
    check(pa.inner_text("#whoName") == "Dr. Cloud", "provider signs up through the server")
    check(pa.evaluate("localStorage.getItem('mend.token')") is not None, "the browser keeps a sign-in token")

    # ---- phone-sized tablet: a patient signs up themselves
    cb, pb = device("patient device 1")
    pb.click("#loginAsPatient")
    check(pb.locator("#lpUser").count() == 1 and pb.locator(".login-name").count() == 0, "patients sign in with a username, no name list")
    pb.click("[data-step='patientNew']")
    pb.fill("#lpName", "Cloud Patient"); pb.fill("#lpUser", USER); pb.fill("#lpPass", UPW); pb.select_option("#lpSide", "left")
    pb.fill("#lfCode", "WRNG-C0DE"); pb.wait_for_selector("#lfName.bad")
    check("isn't right" in pb.inner_text("#lfName"), "a wrong facility code is flagged before sign-up")
    pb.fill("#lfCode", CODE_A); pb.wait_for_selector("#lfName.ok")
    pb.click("#loginPatientNew button[type=submit]")
    pb.wait_for_selector("#vPatient:not([hidden])")
    check(pb.inner_text("#whoName") == "Cloud Patient", "patient creates an account through the server")
    check(pb.get_attribute("#todayBar", "data-state") == "none", "a new patient has no plan yet")

    # a second sign-up with the same username is refused
    _, px = device("someone else")
    px.click("#loginAsPatient"); px.click("[data-step='patientNew']")
    px.fill("#lpName", "Copy Cat"); px.fill("#lpUser", USER); px.fill("#lpPass", "another1"); px.fill("#lfCode", CODE_A); px.click("#loginPatientNew button[type=submit]")
    px.wait_for_selector("#loginErr:not([hidden])")
    check("taken" in px.inner_text("#loginErr"), "a username can only be used once")

    # ---- laptop 1: the patient is on the facility's list right away; the provider builds a plan
    refresh(pa)
    pa.wait_for_selector(f"#pvPatients .pt:has-text('Cloud Patient')", timeout=10000)
    check("Patients at Cloud Test Clinic" in pa.inner_text(".pv-side") and pa.locator("#pvSignups").count() == 0, "the patient shows under the facility's patients, with no approval step")
    pa.locator("#pvPatients .pt", has_text="Cloud Patient").click()
    check(USER in pa.inner_text(".pv-head"), "the provider sees the patient's username")
    today = pa.evaluate("RC.plan.dateKey(new Date())")
    pa.fill("#pvStart", today); pa.dispatch_event("#pvStart", "change")
    pa.click(".calday[data-day='0']")
    pa.fill("#pvPickQ", "Lantern"); pa.click(".pick[data-id='lift']")
    flush(pa)
    check(pa.evaluate("JSON.parse(localStorage.getItem('mend.outbox') || '[]').length") == 0, "plan changes reach the server")

    # ---- a different computer: the patient signs in and sees the plan
    cc, pc = device("patient device 2")
    pc.click("#loginAsPatient"); pc.fill("#lpUser", USER.upper()); pc.fill("#lpPass", "wrong-pass"); pc.click("#loginPatient button[type=submit]")
    pc.wait_for_selector("#loginErr:not([hidden])")
    check(pc.is_visible("#vLogin"), "a wrong patient password does not sign in")
    pc.fill("#lpPass", UPW); pc.click("#loginPatient button[type=submit]")
    pc.wait_for_selector("#vPatient:not([hidden])")
    check(pc.get_attribute("#todayBar", "data-state") == "progress" and "Lantern Lift" in pc.inner_text("#todayBar"), "the patient sees the provider's plan on another computer (username is not case sensitive)")

    # the patient finishes an exercise there and says it hurt
    pid = pc.evaluate("window.__mend.data.activePatientId()")
    at = pc.evaluate("new Date().toISOString()")
    pc.evaluate(f"""window.__mend.data.addSession({{ at: {json.dumps(at)}, id: 'lift', name: 'Lantern Lift', movement: '', side: 'left', patientId: {json.dumps(pid)},
        reps: 10, goal: 10, targetReps: 10, level: 2, seconds: 70, input: 'mouse', completed: true, assigned: true }});
        window.__mend.data.updateSession({json.dumps(pid)}, {json.dumps(at)}, {{ feel: 'hurt' }}); RC.patient.render();""")
    flush(pc)

    # the first device picks it up too
    refresh(pb)
    pb.wait_for_function("window.__mend.data.sessions().length === 1", timeout=10000)
    check(True, "the session shows on the patient's other device")

    # ---- offline: the session waits and is sent when the connection is back
    cc.set_offline(True)
    at2 = pc.evaluate("new Date(Date.now() + 1000).toISOString()")
    pc.evaluate(f"window.__mend.data.addSession({{ at: {json.dumps(at2)}, id: 'pour', name: 'Pour the Tea', patientId: {json.dumps(pid)}, reps: 10, goal: 10, level: 2, seconds: 60, input: 'mouse', completed: true }})")
    pc.wait_for_selector("#syncState:not([hidden])")
    check("Offline" in pc.inner_text("#syncState"), "offline changes are kept and the header says so")
    cc.set_offline(False)
    flush(pc)
    check(pc.evaluate("JSON.parse(localStorage.getItem('mend.outbox') || '[]').length") == 0 and not pc.is_visible("#syncState"), "they are sent once back online")

    # ---- a second provider laptop: same provider, same data
    _, pd = device("provider laptop 2")
    pd.click("#loginAsProvider"); pd.fill("#lvEmail", EMAIL.upper()); pd.fill("#lvPass", PW); pd.click("#loginProvider button[type=submit]")
    pd.wait_for_selector("#vProvider:not([hidden])")
    pd.locator("#pvPatients .pt", has_text="Cloud Patient").click()
    check(pd.locator("#pvPatients .pt", has_text="Cloud Patient").locator(".pt-hurt").count() == 1, "on another laptop the provider sees the patient, flagged for pain")
    pd.click("#pvTabProgress")
    check(pd.locator("#pvSessions tbody tr").count() == 2, "and both sessions, including the one made offline")

    # ---- provider sets a new password: old devices are signed out, the new password works
    pd.click("#pvTabPlan"); pd.click("#pvPwOpen"); pd.fill("#pvPw", "newpass99"); pd.click("#pvPwForm button[type=submit]")
    pd.wait_for_selector("#pvPwForm", state="detached")
    refresh(pc)
    pc.wait_for_selector("#vLogin:not([hidden])", timeout=10000)
    check(pc.evaluate("window.__mend.data.patients().length") == 0, "a new password signs the patient out elsewhere and clears that device")
    pc.click("#loginAsPatient"); pc.fill("#lpUser", USER); pc.fill("#lpPass", "newpass99"); pc.click("#loginPatient button[type=submit]")
    pc.wait_for_selector("#vPatient:not([hidden])")
    check(True, "the patient signs in with the new password")

    # ---- sign out leaves nothing behind on a shared computer
    pd.click("#signOut"); pd.wait_for_selector("#vLogin:not([hidden])")
    check(pd.evaluate("window.__mend.data.patients().length + window.__mend.data.sessions().length") == 0 and pd.evaluate("localStorage.getItem('mend.token')") in (None, "null"), "sign out clears the account's data from this browser")

    # ---- a patient signs up with Google on a new device; the provider sees them
    _, pg = device("google patient")
    pg.evaluate("t => window.__gToken = t", id_token({"sub": "g-" + stamp, "email": f"rosa{stamp}@gmail.com", "name": "Rosa Google"}))
    pg.click("#loginAsPatient"); pg.click("#gBtn #gStub")
    pg.wait_for_selector("#loginGoogleNew")
    check(pg.input_value("#lgName") == "Rosa Google" and f"rosa{stamp}@gmail.com" in pg.inner_text("#login"), "a new Google patient sees Almost done with their Google name and email")
    pg.select_option("#lpSide", "left"); pg.fill("#lfCode", CODE_A); pg.click("#loginGoogleNew button[type=submit]")
    pg.wait_for_selector("#vPatient:not([hidden])")
    check(pg.inner_text("#whoName") == "Rosa Google", "the Google patient account is made and signed in")
    pg.click("#signOut"); pg.wait_for_selector("#vLogin:not([hidden])")
    pg.click("#loginAsPatient"); pg.click("#gBtn #gStub")
    pg.wait_for_selector("#vPatient:not([hidden])")
    check(True, "next time Continue with Google signs straight in")
    refresh(pa)
    pa.wait_for_selector("#pvPatients .pt:has-text('Rosa Google')", timeout=10000)
    check(True, "the Google patient shows for the facility's provider")

    # ---- a provider at another facility can't see or change the facility's patients
    _, pe = device("other provider")
    pe.click("#loginAsProvider"); pe.click("[data-step='providerNew']")
    pe.fill("#lnName", "Dr. Other"); pe.fill("#lnEmail", "other" + EMAIL); pe.fill("#lnPass", PW); pe.fill("#lfCode", CODE_B); pe.click("#loginProviderNew button[type=submit]")
    pe.wait_for_selector("#vProvider:not([hidden])")
    check(pe.locator("#pvPatients .pt", has_text="Cloud Patient").count() == 0 and pe.locator("#pvPatients .pt", has_text="Rosa Google").count() == 0, "a provider at another facility doesn't see them")
    status = pe.evaluate(f"""fetch({json.dumps(args.api)} + '/api/plans/' + {json.dumps(pid)}, {{ method: 'PUT', headers: {{ 'Content-Type': 'application/json', Authorization: 'Bearer ' + JSON.parse(localStorage.getItem('mend.token')) }}, body: JSON.stringify({{ plan: {{ start: '2026-01-01', days: [] }} }}) }}).then(r => r.status)""")
    check(status == 403, f"the server refuses to change another facility's patient (HTTP {status})")

    b.close()

check(not errors, "no JavaScript errors" + ("" if not errors else ": " + "; ".join(errors[:5])))
srv.shutdown()
dev.kill()
print("\nALL PASSED" if not failures else f"\n{len(failures)} FAILED")
sys.exit(1 if failures else 0)
