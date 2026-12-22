"""Plays the reworked camera exercises from made-up camera readings, on a clock the test controls (so it runs fast).

Each case moves a synthetic person or hand the way a patient would, with the trembling a real camera adds, sends it
through js/camtrack.js exactly like a camera frame, and checks how many repetitions the game counts. Most cases also
move the wrong side, or make the wrong movement, and expect none.

Usage:
    pip install playwright && python -m playwright install chromium
    python tests/camgames_test.py            # everything
    python tests/camgames_test.py gate push  # only cases whose name contains one of these
"""
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

RIG = r"""
() => {
  const Cam = RC.Camera, B = RC.Body, R = Math.PI / 180, A = 16 / 9;
  let seed = 7, clock = 1e6; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), jit = (k) => (rnd() + rnd() + rnd() - 1.5) * k;
  performance.now = () => clock;
  Cam.start = async () => {}; Cam.stop = async () => { Cam.running = false; };
  Cam.video = { videoWidth: 1280, videoHeight: 720 };
  RC.CamTrack.state.on = true;
  const P0 = { 0: [0, -.68, -.1], 2: [.03, -.71, -.08], 5: [-.03, -.71, -.08], 7: [.07, -.69, 0], 8: [-.07, -.69, 0], 9: [.02, -.63, -.09], 10: [-.02, -.63, -.09],
    11: [.2, -.5, 0], 12: [-.2, -.5, 0], 13: [.2, -.22, 0], 14: [-.2, -.22, 0], 15: [.2, .04, 0], 16: [-.2, .04, 0], 17: [.21, .12, .01], 18: [-.21, .12, .01], 19: [.19, .12, -.01], 20: [-.19, .12, -.01], 21: [.18, .1, -.02], 22: [-.18, .1, -.02],
    23: [.1, 0, 0], 24: [-.1, 0, 0], 25: [.1, .05, -.4], 26: [-.1, .05, -.4], 27: [.1, .45, -.4], 28: [-.1, .45, -.4], 29: [.1, .5, -.35], 30: [-.1, .5, -.35], 31: [.1, .5, -.55], 32: [-.1, .5, -.55] };
  // arm of side s ("r" | "l"): elbow and wrist in metres, x given toward that side of the body
  const arm = (P, s, el, wr) => { const k = s === "r" ? -1 : 1, i = s === "r" ? 1 : 0; P[13 + i] = [k * el[0], el[1], el[2]]; P[15 + i] = [k * wr[0], wr[1], wr[2]]; for (const h of [17, 19, 21]) P[h + i] = [k * wr[0], wr[1] - .02, wr[2] - .06]; };
  function body(pose, o) {
    const P = JSON.parse(JSON.stringify(P0)); pose(P);
    let W = Array.from({ length: 33 }, (_, i) => (P[i] ? { x: P[i][0], y: P[i][1], z: P[i][2], v: (o.hide || []).includes(i) ? 0.1 : 1 } : { x: 0, y: 0, z: 0, v: 0 }));
    if (o.side) W = W.map((p) => ({ x: -p.z, y: p.y, z: p.x, v: p.v })); // turned side-on, facing the picture's right
    const n = o.noise == null ? .008 : o.noise;
    W = W.map((p) => ({ x: p.x + jit(n), y: p.y + jit(n), z: p.z + jit(n * 3), v: p.v }));
    const lm = W.map((p) => ({ x: .5 + (p.x * .6) / A, y: .62 + p.y * .6, z: p.z, v: p.v })), flat = lm.map((p) => ({ x: p.x * A, y: p.y, z: 0, v: p.v }));
    return { t: clock / 1000, lm, world: W, angles: B.jointAngles(W), angles2d: B.jointAngles(flat), width: 1280, height: 720 };
  }
  // hand: points in palm units [right of the patient, up, toward the camera]; label: the tracker's name for it
  function handOf(pts, label, at = [.5, .5], size = .16) {
    const W = pts.map(([r, u, c]) => ({ x: -r * .09 + jit(.0015), y: -u * .09 + jit(.0015), z: -c * .09 + jit(.003), v: 1 }));
    return { world: W, lm: W.map((p) => ({ x: at[0] + (p.x / .09) * size / A, y: at[1] + (p.y / .09) * size, z: p.z, v: 1 })), label, score: .95 };
  }
  const FL = (o) => Array.from({ length: 21 }, (_, i) => o[i] || [0, 0, 0]);
  const HANDS = {
    // hand up, palm to the camera, tipped `d` degrees to the patient's right at the wrist
    wave: (d) => { const a = d * R, q = (x, y) => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a), 0]; return FL({ 0: [0, 0, 0], 5: q(-.33, .94), 9: q(-.05, 1), 13: q(.2, .94), 17: q(.42, .83), 1: q(-.4, .2), 2: q(-.6, .4), 3: q(-.8, .6), 4: q(-1, .7), 8: q(-.4, 1.9), 12: q(0, 2), 16: q(.3, 1.9), 20: q(.6, 1.6), 6: q(-.35, 1.3), 10: q(0, 1.4), 14: q(.25, 1.3), 18: q(.5, 1.1), 7: q(-.38, 1.6), 11: q(0, 1.7), 15: q(.28, 1.6), 19: q(.55, 1.4) }); },
    // hand pointing at the camera, the knuckles x degrees to the right and y up
    point: (x, y) => { const sx = Math.sin(x * R), sy = Math.sin(y * R), c = Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy)), q = (r, u, l) => [r + sx * l, u + sy * l, c * l]; return FL({ 0: [0, 0, 0], 5: q(-.33, 0, .94), 9: q(-.05, 0, 1), 13: q(.2, 0, .94), 17: q(.42, 0, .83), 8: q(-.4, 0, 1.9), 12: q(0, 0, 2) }); },
    // thumbs-up fist resting on the table, fingers toward the camera, thumb leaning `d` degrees to the patient's right
    thumb: (d) => { const a = d * R, q = (r, u, l) => [r * Math.cos(a) + u * Math.sin(a), u * Math.cos(a) - r * Math.sin(a), l]; return FL({ 0: [0, 0, 0], 5: q(0, .35, .94), 9: q(0, .05, 1), 13: q(0, -.2, .94), 17: q(0, -.42, .83), 1: q(0, .3, .2), 2: q(0, .5, .45), 3: q(0, .75, .5), 4: q(0, .98, .55) }); },
    // thumb, index and middle tips `g` palms apart
    tripod: (g) => { const w = HANDS.wave(0); w[4] = [-.4 - g / 2, 1.2, .3]; w[8] = [-.4 + g / 2, 1.2, .3]; w[12] = [-.4, 1.2 + g * .8, .3]; return w; },
  };
  // run(id, level, side, seconds, motion): motion(t) -> { body: pose fn, o } or { hand: [...] } or null (nobody in view)
  window.run = (id, o) => {
    const def = RC.exercise(id), mv = RC.CamMoves.MOVES[id], level = o.level || 1, side = o.side || "right", T = RC.CamTrack;
    RC.settings.side = side; RC.patientSide && 0;
    const deg = def.levelDeg ? def.levelDeg[level] : null;
    const S = { amp: mv ? mv.deg[level] : 30, deg, level, reps: o.reps || 50, side, camera: true };
    const G = RC.Game; G.current = { def, item: null, cfg: {} }; G.inst = def.make(S); G.inst.S = S; G.state = "play";
    Cam.running = true; const handOnly = !!((mv && mv.handOnly) || def.camHand); Cam.opts.pose = !handOnly; Cam.opts.hands = handOnly; Cam.hand = null; Cam.last = null; T.begin();
    let next = 0, lost = 0, frames = 0, t = 0, vals = [], wrong = null; const titles = new Set(), DT = 1 / 60;
    while (t < o.secs && !G.inst.done) {
      t += DT; clock += DT * 1000;
      if (t >= next) { next = t + 1 / 15 + jit(.02); const m = o.move(t) || {}; Cam.last = m.body ? body(m.body, m.o || {}) : null; Cam.hand = { t: clock / 1000, hands: m.hand || [] }; for (const f of Cam.listeners) f(Cam.last, clock / 1000); for (const f of Cam.handListeners) f(Cam.hand, clock / 1000); }
      const li = T.input(def); frames++;
      if (!li) { lost++; wrong = wrong || T.wrongSide(); continue; }
      const a = Object.assign({ pitch: 0, roll: 0, yaw: 0, acc: 0 }, li.angles); vals.push(li.value);
      G.inst.update(DT, a); G.inst.events.splice(0); if (Math.random() < .1) titles.add(G.inst.status().title);
    }
    const r = { reps: G.inst.reps(), lost: +(lost / frames).toFixed(2), min: +Math.min(...vals).toFixed(1), max: +Math.max(...vals).toFixed(1), wrong, titles: [...titles].slice(0, 12), stats: G.inst.stats() };
    if (G.inst.dispose) G.inst.dispose(); G.inst = null; G.state = "setup"; return r;
  };
  const S1 = (t, p) => (1 - Math.cos((2 * Math.PI * t) / p)) / 2, lerp = (a, b, u) => a + (b - a) * u; // 0 -> 1 -> 0 over p seconds
  // one rep every p seconds after w seconds of rest: up, hold about a third of the time, down, rest
  const rep = (t, p, w = 1.5) => { if (t < w) return 0; const u = ((t - w) % p) / p; const e = (x) => x * x * (3 - 2 * x); return u < .2 ? e(u / .2) : u < .55 ? 1 : u < .75 ? 1 - e((u - .55) / .2) : 0; };
  const fore = (s, d) => (P) => arm(P, s, [.22, -.23, .02], [.22 + Math.sin(d * R) * .24, -.23, -Math.cos(d * R) * .24]); // elbow tucked, forearm turned d degrees out
  const raise = (s, d) => (P) => arm(P, s, [.2 + Math.sin(d * R) * .28, -.5 + Math.cos(d * R) * .28, 0], [.2 + Math.sin(d * R) * .54, -.5 + Math.cos(d * R) * .54, 0]);
  const both = (...f) => (P) => f.forEach((x) => x(P)), other = { r: "l", l: "r" };
  const cup = (s, u, side = 0) => (P) => arm(P, s, [.27, -.24, -.1], [lerp(.2, .04, u) + side, lerp(-.02, -.58, u), lerp(-.25, -.16, u)]);
  const push = (u) => (P) => { // the hand goes from the chest to straight ahead; the elbow is where a 28 cm upper arm and a 26 cm forearm put it
    const y = lerp(-.36, -.49, u), z = lerp(-.14, -.535, u), dy = y + .5, d = Math.min(.5399, Math.hypot(dy, z)), a = (.28 ** 2 - .26 ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, .28 ** 2 - a * a));
    arm(P, "r", [.2, -.5 + (dy * a - z * h) / d, (z * a + dy * h) / d], [.2, y, z]);
  };
  const shrug = (r, l) => (P) => { P[12][1] -= r * .045; P[11][1] -= l * .045; };
  const squeeze = (r, l) => both((P) => arm(P, "r", [lerp(.22, .27, r), -.24, lerp(-.06, .12, r)], [lerp(.03, .27, r), -.2, -.2]), (P) => arm(P, "l", [lerp(.22, .27, l), -.24, lerp(-.06, .12, l)], [lerp(.03, .27, l), -.2, -.2]));
  const circle = (t, dir, r, p = 3) => { const a = Math.max(0, t - 1.5) / p * 2 * Math.PI * dir; return t < 1.5 ? [0, 0] : [Math.cos(a) * r, Math.sin(a) * r]; };
  const turn = (t, p) => (Math.floor((t - 1.5) / p) % 2 ? -1 : 1); // the cups stand right, left, right...
  const cyc = (n, p, w = 1.5) => n * p + w + .4;
  window.CASES = {
    gate_right_only_right_counts: () => [run("gate", { secs: cyc(5, 4), move: (t) => ({ body: both(fore("r", rep(t, 4) * 45 - rep(t - 2, 4) * 40), fore("l", 60 * S1(t, 1.7))) }) }), (r) => r.reps >= 4 && r.reps <= 5],
    gate_right_hidden_left_moving: () => [run("gate", { secs: 15, move: (t) => ({ body: both(fore("l", 60 * S1(t, 3) - 30)), o: { hide: [12, 14, 16] } }) }), (r) => r.reps === 0 && r.lost > .8],
    gate_left: () => [run("gate", { side: "left", secs: cyc(5, 4), move: (t) => ({ body: both(fore("l", rep(t, 4) * 45 - rep(t - 2, 4) * 40)) }) }), (r) => r.reps >= 4 && r.reps <= 5],
    sideraise_other_arm: () => [run("sideraise", { level: 2, secs: 15, move: (t) => ({ body: raise("l", 130 * rep(t, 5)) }) }), (r) => r.reps === 0],
    sideraise_right: () => [run("sideraise", { level: 1, secs: cyc(3, 5), move: (t) => ({ body: raise("r", 110 * rep(t, 5)) }) }), (r) => r.reps === 3],
    lift_other_arm: () => [run("lift", { level: 1, secs: 15, move: (t) => ({ body: raise("l", 130 * rep(t, 5)) }) }), (r) => r.reps === 0],
    kneeext_other_leg: () => [run("kneeext", { level: 1, secs: 15, move: (t) => ({ body: (P) => { P[27] = [.1, .05 + .4 * (1 - rep(t, 5)), -.4 - .4 * rep(t, 5)]; }, o: { side: true } }) }), (r) => r.reps === 0],
    cupmouth_facing: () => [run("cupmouth", { level: 2, secs: cyc(4, 6), move: (t) => ({ body: cup("r", rep(t, 6)), o: rep(t, 6) > .6 ? { hide: [9, 10] } : {} }) }), (r) => r.reps === 4],
    cupmouth_face_covered: () => [run("cupmouth", { level: 2, secs: cyc(3, 6), move: (t) => ({ body: cup("r", rep(t, 6)), o: rep(t, 6) > .6 ? { hide: [0, 2, 5, 7, 8, 9, 10] } : {} }) }), (r) => r.reps === 3],
    cupmouth_halfway: () => [run("cupmouth", { level: 2, secs: 14, move: (t) => ({ body: cup("r", .5 * rep(t, 6)) }) }), (r) => r.reps === 0],
    push_side_on: () => [run("push", { level: 2, secs: cyc(5, 3), move: (t) => ({ body: push(rep(t, 3)), o: { side: true } }) }), (r) => r.reps === 5],
    push_trembling_at_chest: () => [run("push", { level: 1, secs: 12, move: () => ({ body: push(.05), o: { side: true, noise: .03 } }) }), (r) => r.reps === 0],
    push_halfway: () => [run("push", { level: 2, secs: 12, move: (t) => ({ body: push(.4 * rep(t, 3)), o: { side: true } }) }), (r) => r.reps === 0],
    shrugs_selected: () => [run("shrugs", { level: 2, secs: cyc(5, 5), move: (t) => ({ body: shrug(rep(t, 5), 0), o: { noise: .004 } }) }), (r) => r.reps === 5],
    shrugs_both: () => [run("shrugs", { level: 2, secs: cyc(5, 5), move: (t) => ({ body: shrug(rep(t, 5), rep(t, 5)), o: { noise: .004 } }) }), (r) => r.reps === 5],
    shrugs_other: () => [run("shrugs", { level: 1, secs: 20, move: (t) => ({ body: shrug(.25 * rep(t, 5), rep(t, 5)), o: { noise: .004 } }) }), (r) => r.reps === 0],
    shrugs_left: () => [run("shrugs", { side: "left", level: 2, secs: cyc(3, 5), move: (t) => ({ body: shrug(0, rep(t, 5)), o: { noise: .004 } }) }), (r) => r.reps === 3],
    bladesqueeze: () => [run("bladesqueeze", { level: 2, secs: cyc(6, 7), move: (t) => { const u = rep(t, 7) * (1 - .12 * S1(t, .9)); return { body: squeeze(u, u) }; } }), (r) => r.reps === 6],
    bladesqueeze_one_arm: () => [run("bladesqueeze", { level: 1, secs: 20, move: (t) => ({ body: squeeze(0, rep(t, 5)) }) }), (r) => r.reps === 0],
    pour_right_hand: () => [run("pour", { level: 1, reps: 3, secs: 45, move: (t) => ({ hand: [handOf(HANDS.thumb(38 * rep(t, 9) * turn(t, 9)), "Right")] }) }), (r) => r.reps === 3 && r.max > 25 && r.min < -25],
    pour_left_hand: () => [run("pour", { side: "left", level: 2, reps: 2, secs: 45, move: (t) => ({ hand: [handOf(HANDS.thumb(48 * rep(t, 9) * turn(t, 9)), "Left")] }) }), (r) => r.reps === 2],
    pour_fast_is_fine_on_medium: () => [run("pour", { level: 2, reps: 3, secs: 40, move: (t) => ({ hand: [handOf(HANDS.thumb(70 * rep(t, 9) * turn(t, 9)), "Right")] }) }), (r) => r.reps === 3 && !r.stats.some((s) => s[0] === "Spills") && !r.titles.some((x) => /spill|fast/i.test(x))],
    wiper: () => [run("wiper", { level: 2, secs: cyc(5, 3), move: (t) => ({ hand: [handOf(HANDS.wave(t < 1.5 ? 0 : 18 * Math.sin((t - 1.5) * 2 * Math.PI / 3)), "Right")] }) }), (r) => r.reps === 5],
    wiper_small_tremble: () => [run("wiper", { level: 1, secs: 12, move: (t) => ({ hand: [handOf(HANDS.wave(3 * Math.sin(t * 9)), "Right")] }) }), (r) => r.reps === 0],
    wristcircle_both_ways: () => [run("wristcircle", { level: 2, reps: 4, secs: 22, move: (t) => ({ hand: [handOf(HANDS.point(...(t < 7.8 ? circle(t, 1, 18) : circle(t - 6.3, -1, 18))), "Right")] }) }), (r) => r.reps === 4],
    wristcircle_wrong_way: () => [run("wristcircle", { level: 1, reps: 4, secs: 14, move: (t) => ({ hand: [handOf(HANDS.point(...circle(t, -1, 18)), "Right")] }) }), (r) => r.reps === 0 && r.titles.some((x) => /Other way/.test(x))],
    wristcircle_up_and_down: () => [run("wristcircle", { level: 1, reps: 4, secs: 20, move: (t) => ({ hand: [handOf(HANDS.point(2 * Math.sin(t), t < 1.5 ? 0 : 25 * Math.sin(t * 3)), "Right")] }) }), (r) => r.reps === 0 && r.titles.some((x) => /around the edge/.test(x))],
    wristcircle_side_to_side: () => [run("wristcircle", { level: 1, reps: 4, secs: 20, move: (t) => ({ hand: [handOf(HANDS.point(t < 1.5 ? 0 : 25 * Math.sin(t * 3), 2 * Math.sin(t)), "Right")] }) }), (r) => r.reps === 0],
    wristcircle_hand_not_at_camera: () => [run("wristcircle", { level: 1, reps: 4, secs: 12, move: (t) => ({ hand: [handOf(HANDS.wave(25 * Math.sin(t * 3)), "Right")] }) }), (r) => r.reps === 0 && r.titles.some((x) => /Point your hand/.test(x))],
    tripod: () => [run("tripod", { level: 1, secs: cyc(6, 5), move: (t) => ({ hand: [handOf(HANDS.tripod(1 - .92 * rep(t, 5)), "Right")] }) }), (r) => r.reps === 6],
    tripod_left_hand_shown_for_right: () => [run("tripod", { level: 1, secs: 15, move: (t) => ({ hand: [handOf(HANDS.tripod(1 - .92 * rep(t, 5, 2)), "Left")] }) }), (r) => r.reps === 0 && /other hand/.test(r.wrong || "")],
    tripod_both_hands_only_right_counts: () => [run("tripod", { level: 1, secs: cyc(3, 5), move: (t) => ({ hand: [handOf(HANDS.tripod(1 - .92 * S1(t, 2)), "Left", [.75, .5], .22), handOf(HANDS.tripod(1 - .92 * rep(t, 5)), "Right", [.3, .5])] }) }), (r) => r.reps === 3],
    tripod_name_flickers: () => [run("tripod", { level: 1, secs: cyc(4, 5), move: (t) => ({ hand: [handOf(HANDS.tripod(1 - .92 * rep(t, 5)), rnd() < .25 ? "Left" : "Right")] }) }), (r) => r.reps === 4],
  };
  return Object.keys(CASES);
}
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    want = sys.argv[1:]
    socketserver.ThreadingTCPServer.daemon_threads = True
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    fails, errs = [], []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://localhost:{srv.server_address[1]}/app.html")
        pg.evaluate("localStorage.clear(); RC.demoMode.start()")
        for name in pg.evaluate(RIG):
            if want and not any(w in name for w in want):
                continue
            r, ok = pg.evaluate("(n) => { const [r, ok] = CASES[n](); return [r, !!ok(r)]; }", name)
            print(("PASS " if ok else "FAIL ") + name + f": {r['reps']} counted" + ("" if ok else " " + json.dumps(r)), flush=True)
            if not ok:
                fails.append(name)
        b.close()
    if errs:
        fails.append("page errors: " + "; ".join(errs[:3])); print(fails[-1])
    print(f"\n{len(fails)} failed" if fails else "\nall passed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
