// ReConnect app (iPhone, iPad, Android): starts the web app inside the native shell.
//
// The app's pages load from the app itself (capacitor://localhost on iOS, https://localhost on Android),
// never from the internet, so nothing can change the app's code after Apple or Google reviewed it.
// This file replaces the app's <script> tags (scripts/build-www.mjs moves them into SCRIPTS below) so that
// the sign-in token can be read from the phone's secure storage (iOS Keychain, Android Keystore) before
// any app script asks for it. The token never goes into localStorage in the app.
(function () {
  "use strict";
  var SCRIPTS = /*SCRIPTS*/[]/*END*/;
  var cap = window.capacitorExports || {};
  var C = window.Capacitor;
  var native = !!(C && typeof C.isNativePlatform === "function" && C.isNativePlatform());
  var platform = native ? C.getPlatform() : "web";

  // The accounts server, HTTPS only. js/config.js keeps an address that is already set.
  window.MEND_RELAY_URL = "https://api.reconnectrehab.app";

  var NS = (window.RCNative = { native: native, platform: platform, secret: {} });
  if (native) document.documentElement.classList.add("app-native", "app-" + platform);

  // ---- sign-in token in secure storage
  var SECRET = ["mend.token"]; // keys of RC.store that live in secure storage, never in localStorage
  var PREFIX = "reconnect_";
  var SS = native && cap.registerPlugin ? cap.registerPlugin("SecureStorage") : null;
  var WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1; // iOS Keychain: readable while unlocked, never synced or restored to another phone
  NS.secretKeys = SECRET;
  NS.writeSecret = function (k, json) {
    NS.secret[k] = json;
    if (!SS) return;
    var p = json == null
      ? SS.internalRemoveItem({ prefixedKey: PREFIX + k, sync: false })
      : SS.internalSetItem({ prefixedKey: PREFIX + k, data: json, sync: false, access: WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    p.catch(function (e) { console.warn("ReConnect: secure storage write failed", e && e.message); });
  };
  function readSecret(k) {
    if (!SS) return Promise.resolve();
    return SS.internalGetItem({ prefixedKey: PREFIX + k, sync: false })
      .then(function (r) { NS.secret[k] = r && r.data != null ? r.data : null; })
      .catch(function () { NS.secret[k] = null; })
      .then(function () {
        // Never leave a copy in localStorage (for example from a test build).
        var old = null;
        try { old = localStorage.getItem(k); localStorage.removeItem(k); } catch (_) {}
        if (old != null && old !== "null" && NS.secret[k] == null) NS.writeSecret(k, old);
      });
  }
  function hydrate() {
    if (!SS) return Promise.resolve();
    var all = Promise.all(SECRET.map(readSecret));
    var late = new Promise(function (res) { setTimeout(res, 4000); }); // never hang on a broken keychain
    return Promise.race([all, late]);
  }

  // ---- phone defaults: the lighter pose model (the app leaves the computer-only models out)
  try { if (localStorage.getItem("mend.cam.model") == null) localStorage.setItem("mend.cam.model", JSON.stringify("full")); } catch (_) {}

  // ---- start
  function load() {
    var head = document.head;
    SCRIPTS.forEach(function (src) {
      var s = document.createElement("script");
      s.src = src;
      s.async = false; // run in the listed order, as the plain tags did
      s.onerror = function () { console.error("ReConnect: could not load " + src); };
      head.appendChild(s);
    });
  }
  function ready(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true }); else fn(); }
  hydrate().then(function () { ready(load); }, function () { ready(load); });
})();
