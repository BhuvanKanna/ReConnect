"""Accounts server end to end: the same accounts and data on different devices.

Each browser context is a separate device (its own storage). Needs the Worker running locally:

    cd relay && npx wrangler d1 migrations apply reconnect --local && npx wrangler dev --port 8787
    python tests/cloud_test.py                       # or --api http://127.0.0.1:8787
"""
import argparse, http.server, json, os, sys, threading, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--api", default="http://127.0.0.1:8787")
args = ap.parse_args()
try:
    urllib.request.urlopen(args.api + "/api/health", timeout=5).read()
except Exception as e:
    sys.exit(f"Accounts server not reachable at {args.api} ({e}). Start it with `npx wrangler dev` in relay/.")

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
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
USER, UPW = f"pat{stamp}", "secret1"

with sync_playwright() as p:
    b = p.chromium.launch()
    def device(name):
        ctx = b.new_context(viewport={"width": 1280, "height": 860})
        ctx.add_init_script("window.MEND_API_URL = " + json.dumps(args.api) + "; window.MEND_RELAY_URL = '';")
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
    pa.fill("#lnName", "Dr. Cloud"); pa.fill("#lnEmail", EMAIL); pa.fill("#lnPass", PW); pa.click("#loginProviderNew button[type=submit]")
    pa.wait_for_selector("#vProvider:not([hidden])")
    check(pa.inner_text("#whoName") == "Dr. Cloud", "provider signs up through the server")
    check(pa.evaluate("localStorage.getItem('mend.token')") is not None, "the browser keeps a sign-in token")

    # ---- phone-sized tablet: a patient signs up themselves
    cb, pb = device("patient device 1")
    pb.click("#loginAsPatient")
    check(pb.locator("#lpUser").count() == 1 and pb.locator(".login-name").count() == 0, "patients sign in with a username, no name list")
    pb.click("[data-step='patientNew']")
    pb.fill("#lpName", "Cloud Patient"); pb.fill("#lpUser", USER); pb.fill("#lpPass", UPW); pb.select_option("#lpSide", "left")
    pb.click("#loginPatientNew button[type=submit]")
    pb.wait_for_selector("#vPatient:not([hidden])")
    check(pb.inner_text("#whoName") == "Cloud Patient", "patient creates an account through the server")
    check(pb.get_attribute("#todayBar", "data-state") == "none", "a new patient has no plan yet")

    # a second sign-up with the same username is refused
    _, px = device("someone else")
    px.click("#loginAsPatient"); px.click("[data-step='patientNew']")
    px.fill("#lpName", "Copy Cat"); px.fill("#lpUser", USER); px.fill("#lpPass", "another1"); px.click("#loginPatientNew button[type=submit]")
    px.wait_for_selector("#loginErr:not([hidden])")
    check("taken" in px.inner_text("#loginErr"), "a username can only be used once")

    # ---- laptop 1: the sign-up appears; the provider adds them and builds a plan
    refresh(pa)
    pa.wait_for_selector(f"#pvSignups .pv-signup:has-text('Cloud Patient')", timeout=10000)
    check(True, "the patient's sign-up shows on the provider portal")
    pa.locator("#pvSignups .pv-signup", has_text="Cloud Patient").locator(".pv-approve").click()
    pa.wait_for_selector("#pvPatients .pt:has-text('Cloud Patient')")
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
    pd.click("#pvTabPlan"); pd.click("#pvPwOpen"); pd.fill("#pvPw", "newpass9"); pd.click("#pvPwForm button[type=submit]")
    pd.wait_for_selector("#pvPwForm", state="detached")
    refresh(pc)
    pc.wait_for_selector("#vLogin:not([hidden])", timeout=10000)
    check(pc.evaluate("window.__mend.data.patients().length") == 0, "a new password signs the patient out elsewhere and clears that device")
    pc.click("#loginAsPatient"); pc.fill("#lpUser", USER); pc.fill("#lpPass", "newpass9"); pc.click("#loginPatient button[type=submit]")
    pc.wait_for_selector("#vPatient:not([hidden])")
    check(True, "the patient signs in with the new password")

    # ---- sign out leaves nothing behind on a shared computer
    pd.click("#signOut"); pd.wait_for_selector("#vLogin:not([hidden])")
    check(pd.evaluate("window.__mend.data.patients().length + window.__mend.data.sessions().length") == 0 and pd.evaluate("localStorage.getItem('mend.token')") in (None, "null"), "sign out clears the account's data from this browser")

    # ---- a provider can't see patients who aren't on their list
    _, pe = device("other provider")
    pe.click("#loginAsProvider"); pe.click("[data-step='providerNew']")
    pe.fill("#lnName", "Dr. Other"); pe.fill("#lnEmail", "other" + EMAIL); pe.fill("#lnPass", PW); pe.click("#loginProviderNew button[type=submit]")
    pe.wait_for_selector("#vProvider:not([hidden])")
    check(pe.locator("#pvPatients .pt", has_text="Cloud Patient").count() == 0 and pe.locator(".pv-signup", has_text="Cloud Patient").count() == 0, "another provider doesn't see a patient already added by someone else")
    status = pe.evaluate(f"""fetch({json.dumps(args.api)} + '/api/plans/' + {json.dumps(pid)}, {{ method: 'PUT', headers: {{ 'Content-Type': 'application/json', Authorization: 'Bearer ' + JSON.parse(localStorage.getItem('mend.token')) }}, body: JSON.stringify({{ plan: {{ start: '2026-01-01', days: [] }} }}) }}).then(r => r.status)""")
    check(status == 403, f"the server refuses to change another provider's patient (HTTP {status})")

    b.close()

check(not errors, "no JavaScript errors" + ("" if not errors else ": " + "; ".join(errors[:5])))
srv.shutdown()
print("\nALL PASSED" if not failures else f"\n{len(failures)} FAILED")
sys.exit(1 if failures else 0)
