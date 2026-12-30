// ReConnect app: runs right after js/core.js (scripts/build-www.mjs puts it there). RC.store reads and
// writes localStorage; for the sign-in token it uses the copy that native/boot.js read from secure
// storage, and saves changes back there. Other keys are unchanged.
(function () {
  "use strict";
  var NS = window.RCNative, s = window.RC && window.RC.store;
  if (!NS || !s) return;
  var get = s.get, set = s.set;
  s.get = function (k, d) {
    if (NS.secretKeys.indexOf(k) < 0) return get.call(s, k, d);
    var v = NS.secret[k];
    if (v == null) return d;
    try { return JSON.parse(v); } catch (_) { return d; }
  };
  s.set = function (k, v) {
    if (NS.secretKeys.indexOf(k) < 0) return set.call(s, k, v);
    NS.writeSecret(k, v == null ? null : JSON.stringify(v));
  };
})();
