"""Every setting on every exercise's setup sheet works and reaches the game.

For each exercise: every choice of repetitions, level or degrees, and time can be picked, shows as picked, and is what
the exercise is then built with; the - and + buttons change the number and stop at both ends; the choice is remembered.
Then the same for work a therapist assigned, which can be changed for the day without changing the plan.

Usage:
    pip install playwright && python -m playwright install chromium
    python tests/settings_test.py
"""
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECK = r"""
() => {
  RC.CamTrack.enable = () => {}; RC.Scene3D.ready = () => false;
  const bad = [], G = RC.Game, $ = (s) => document.querySelector(s); let n = 0;
  const note = (d, what) => bad.push(d.id + ": " + what);
  const start = () => { $("#goStart").click(); const i = G.inst; G.state = "setup"; return i; };
  for (const d of RC.EXERCISES) {
    const p = d.params || {}, L = d.levelDeg;
    if (L && !(L[1] < L[2] && L[2] < L[3])) note(d, "targets don't go up with the level");
    for (const [id, key, vals] of [["setReps", "reps", p.reps], ["setLevel", "level", p.level], ["setDur", "durationS", p.durationS]]) for (const v of vals || []) {
      n++; RC.openActivity(d); const b = $(`#${id} [data-v="${v}"]`); if (!b) { note(d, `no ${key} ${v} button`); continue; }
      b.click(); const on = $(`#${id} [aria-pressed=true]`); if (!on || +on.dataset.v !== v) note(d, `${key} ${v} isn't shown as picked`);
      const i = start(); if (!i) { note(d, `${key} ${v} doesn't start`); continue; }
      if (i.S[key] !== v) note(d, `${key} ${v} reaches the game as ${i.S[key]}`);
      if (key === "reps" && i.goal() !== v) note(d, `asked for ${v} repetitions, the game wants ${i.goal()}`);
      if (key === "level" && L && i.S.deg !== L[v]) note(d, `level ${v} is ${L[v]} but the game got ${i.S.deg}`);
      RC.openActivity(d); if (+($(`#${id} [aria-pressed=true]`) || { dataset: {} }).dataset.v !== v) note(d, `${key} ${v} isn't remembered`);
    }
    for (const key of ["reps", "deg"]) {
      RC.openActivity(d); const st = () => $(`.stepper[data-key="${key}"]`), val = () => { const box = st().querySelector("input"); return box ? parseFloat(box.value) : parseFloat(st().querySelector("b").textContent); };
      if (!st()) { if (key === "reps" ? p.reps : L) note(d, `no - and + for ${key}`); continue; }
      const seen = [val()];
      for (const dir of [1, -1]) {
        let k = 0; for (; k < 200 && !st().querySelector(`[data-d="${dir}"]`).disabled; k++) { const was = val(); st().querySelector(`[data-d="${dir}"]`).click(); if (Math.sign(val() - was) !== dir) { note(d, `${key} ${dir > 0 ? "+" : "-"} went from ${was} to ${val()}`); break; } n++; }
        if (k >= 200) note(d, `${key} never stops`); seen.push(val());
        const i = start(); if (key === "reps" ? i.goal() !== val() : i.S.deg !== val()) note(d, `${key} ${val()} isn't what the game uses`);
        if (key === "deg" && RC.CamMoves.MOVES[d.id] && i.S.amp !== val()) note(d, `target ${val()} but the size is ${i.S.amp}`);
        RC.openActivity(d);
      }
      if (seen[1] <= seen[2]) note(d, `${key} has no range`);
    }
  }
  return { bad, n };
}
"""
ASSIGNED = r"""
() => {
  const D = window.__mend.data, $ = (s) => document.querySelector(s), out = {}; RC.demoMode.stop && RC.demoMode.stop();
  D.resetDemo({ todayItems: [{ exerciseId: "lift", reps: 10, level: 2, durationS: null }] }); D.setActivePatient("p_bhuvan"); RC.goHome();
  const item = { exerciseId: "lift", reps: 10, level: 2, durationS: null }, d = RC.exercise("lift"), open = () => RC.openActivity(d, { item });
  open(); out.locked = [...document.querySelectorAll(".setctl button")].filter((b) => b.disabled).length;
  out.note = $("#planNote").textContent; $('#setReps [data-v="6"]').click(); out.less = $("#planNote").textContent;
  $("#goStart").click(); out.goal = RC.Game.inst.goal(); RC.Game.state = "setup";
  open(); out.again = +$("#setReps [aria-pressed=true]").dataset.v; // the plan's number is back
  $('.stepper[data-key="deg"] [data-d="1"]').click(); $("#goStart").click(); out.deg = RC.Game.inst.S.deg; out.base = d.levelDeg[2]; RC.Game.state = "setup";
  return out;
}
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.daemon_threads = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errs, fails = [], []


def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg, flush=True)
    if not ok:
        fails.append(msg)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.add_init_script('window.MEND_API_URL = "";')
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://localhost:{srv.server_address[1]}/app.html")
    pg.evaluate("RC.demoMode.start()")
    r = pg.evaluate(CHECK)
    check(not r["bad"], f"{r['n']} settings picked across every exercise, all reach the game" + "".join("\n     " + x for x in r["bad"][:60]))
    a = pg.evaluate(ASSIGNED)
    check(a["locked"] == 0, "nothing is locked on assigned work")
    check("Set by your therapist" in a["note"] and "won't tick off" not in a["note"], "the sheet says what the therapist set")
    check("won't tick off" in a["less"] and a["goal"] == 6, "picking less works, and says it won't tick off the plan")
    check(a["again"] == 10, "opening it again starts from the plan")
    check(a["deg"] > a["base"], f"the degrees can be raised on assigned work ({a['base']} to {a['deg']})")
    check(not errs, "no page errors" + (": " + "; ".join(errs[:3]) if errs else ""))
    b.close()
print(f"\n{len(fails)} failed" if fails else "\nall passed")
sys.exit(1 if fails else 0)
