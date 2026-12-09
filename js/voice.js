// Reading aloud: the setup sheet on request ("Read it to me"), and, with Voice on, short spoken cues
// while an exercise runs (the banner's title when it changes) and the result at the end.
// Uses the browser's own speech (speechSynthesis); does nothing where there is none.
(() => {
"use strict";
const RC = window.RC;
const { settings, saveSettings } = RC;
const ok = typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance === "function";
const GAP = 1400; // ms between spoken cues, so a fast run of changes doesn't turn into a stream of words

// HTML to plain words: tags out, entities in, spacing tidied.
function plain(html) {
  const el = document.createElement("div");
  el.innerHTML = String(html || "").replace(/<(br|\/p|\/li|\/h\d)\b[^>]*>/gi, ". ");
  return (el.textContent || "").replace(/\s*\.\s*(\.\s*)+/g, ". ").replace(/\s+/g, " ").trim();
}

// A clear English voice: the system default if it is English, otherwise the first English one.
let voice = null;
function pickVoice() {
  try {
    const vs = speechSynthesis.getVoices().filter((v) => /^en\b|^en-/i.test(v.lang));
    voice = vs.find((v) => v.default) || vs.find((v) => /en-US/i.test(v.lang)) || vs[0] || null;
  } catch (_) { voice = null; }
}
if (ok) { pickVoice(); try { speechSynthesis.addEventListener("voiceschanged", pickVoice); } catch (_) {} }

let onEnd = null;
function say(text, opts = {}) {
  if (!ok) return false;
  const t = plain(text);
  if (!t) return false;
  try {
    if (opts.queue !== true) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.rate = opts.rate || 0.9; u.lang = (voice && voice.lang) || "en-US";
    if (voice) u.voice = voice;
    const done = opts.onEnd;
    u.onend = u.onerror = () => { if (done) done(); };
    speechSynthesis.speak(u);
    return true;
  } catch (_) { return false; }
}
function stop() { if (ok) try { speechSynthesis.cancel(); } catch (_) {} clearTimeout(cueTimer); if (onEnd) { const f = onEnd; onEnd = null; f(); } }
const speaking = () => ok && speechSynthesis.speaking;

// Spoken cues during play: say the banner title when it changes, at most one every GAP ms;
// a change inside the gap is said when the gap ends, if it is still what the banner shows.
let lastTitle = "", lastAt = 0, cueTimer = 0;
function cue(title) {
  if (!ok || !settings.voice || !title || title === lastTitle) return;
  lastTitle = title;
  const wait = lastAt + GAP - performance.now();
  clearTimeout(cueTimer);
  if (wait <= 0) { lastAt = performance.now(); say(title, { rate: 0.95 }); }
  else cueTimer = setTimeout(() => { if (lastTitle === title) { lastAt = performance.now(); say(title, { rate: 0.95 }); } }, wait);
}
function resetCues() { lastTitle = ""; lastAt = 0; clearTimeout(cueTimer); }

function setOn(on) { settings.voice = !!on; saveSettings(); if (!on) stop(); render(); }
function render() {
  const b = document.getElementById("btnVoice");
  if (!b) return;
  b.hidden = !ok;
  b.textContent = settings.voice ? "Voice on" : "Voice off";
  b.setAttribute("aria-pressed", String(!!settings.voice));
}
document.addEventListener("click", (e) => { if (e.target.closest("#btnVoice")) setOn(!settings.voice); });

// A "Read it to me" button that reads `getText()` and turns into "Stop reading" while it speaks.
function readButton(btn, getText) {
  if (!btn) return;
  if (!ok) { btn.hidden = true; return; }
  const idle = btn.innerHTML;
  const reset = () => { btn.innerHTML = idle; btn.setAttribute("aria-pressed", "false"); };
  btn.addEventListener("click", () => {
    if (btn.getAttribute("aria-pressed") === "true") { stop(); return; }
    stop();
    btn.textContent = "Stop reading"; btn.setAttribute("aria-pressed", "true");
    // A fresh function per reading, so the end of an earlier (cancelled) reading can't reset this one.
    const mine = () => reset();
    onEnd = mine;
    if (!say(getText(), { onEnd: () => { if (onEnd === mine) { onEnd = null; mine(); } } })) { onEnd = null; reset(); }
  });
}

RC.voice = { ok, say, stop, cue, resetCues, plain, render, readButton, speaking, setOn };
})();
