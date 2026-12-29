// ReConnect app: fills in two browser features that the phone's web view lacks or limits, using native
// plugins, so js/voice.js and js/mobile.js work unchanged.
// - Read aloud: Android's web view has no speechSynthesis. The app speaks through the phone's own
//   text-to-speech instead (iOS keeps the web view's, which works).
// - Keep the screen on during an exercise: navigator.wakeLock is missing or limited in web views, so it
//   uses the KeepAwake plugin.
(function () {
  "use strict";
  var NS = window.RCNative, cap = window.capacitorExports || {};
  if (!NS || !NS.native || !cap.registerPlugin) return;

  if (NS.platform === "android" || typeof window.speechSynthesis === "undefined") {
    var TTS = cap.registerPlugin("TextToSpeech");
    var speaking = false, gen = 0, chain = Promise.resolve(), pending = [];
    var Utterance = function (text) {
      this.text = String(text == null ? "" : text); this.lang = "en-US"; this.rate = 1; this.pitch = 1; this.volume = 1;
      this.voice = null; this.onend = null; this.onerror = null; this.onstart = null;
    };
    var fire = function (u, type) { var f = u && u["on" + type]; if (typeof f === "function") try { f.call(u, { type: type, utterance: u }); } catch (_) {} };
    var synth = {
      get speaking() { return speaking; },
      get pending() { return pending.length > 0; },
      get paused() { return false; },
      getVoices: function () { return []; }, // the phone's default voice is used
      addEventListener: function () {}, removeEventListener: function () {},
      pause: function () {}, resume: function () {},
      cancel: function () {
        gen++;
        var dropped = pending.splice(0);
        speaking = false;
        chain = Promise.resolve(); // don't wait on a stopped request that never settles
        TTS.stop().catch(function () {});
        dropped.forEach(function (u) { fire(u, "error"); });
      },
      speak: function (u) {
        var g = gen;
        pending.push(u);
        chain = chain.then(function () {
          if (g !== gen) return;
          speaking = true; fire(u, "start");
          return TTS.speak({ text: u.text, lang: u.lang || "en-US", rate: Math.max(0.1, Math.min(2, u.rate || 1)), pitch: u.pitch || 1, volume: u.volume == null ? 1 : u.volume, queueStrategy: 0 })
            .then(function () { if (g === gen) fire(u, "end"); }, function () { if (g === gen) fire(u, "error"); })
            .then(function () { var i = pending.indexOf(u); if (i >= 0) pending.splice(i, 1); if (g === gen) speaking = pending.length > 0; });
        });
      },
    };
    try {
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance, configurable: true, writable: true });
    } catch (e) { console.warn("ReConnect: read aloud unavailable", e && e.message); }
  }

  var Awake = cap.registerPlugin("KeepAwake");
  var held = 0;
  var wakeLock = {
    request: function () {
      held++;
      var listeners = [], released = false;
      var sentinel = {
        type: "screen",
        get released() { return released; },
        addEventListener: function (t, f) { if (t === "release") listeners.push(f); },
        removeEventListener: function (t, f) { var i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); },
        release: function () {
          if (released) return Promise.resolve();
          released = true; held = Math.max(0, held - 1);
          listeners.forEach(function (f) { try { f({ type: "release" }); } catch (_) {} });
          return held ? Promise.resolve() : Awake.allowSleep().catch(function () {});
        },
      };
      return Awake.keepAwake().then(function () { return sentinel; });
    },
  };
  try { Object.defineProperty(navigator, "wakeLock", { value: wakeLock, configurable: true }); }
  catch (e) { console.warn("ReConnect: keep-awake unavailable", e && e.message); }
})();
