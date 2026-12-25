(() => {
"use strict";
// Phone pairing was taken out of the site in Dec 2026: the webcam and the mouse cover every exercise.
// This stub keeps the names other scripts call (engine.js, app.js, games) so nothing else changes.
// The full pairing code (this file's old version, phone.html, js/relay.js, PeerJS, the QR code) is on
// the branch phone-pairing-archive; docs/phone-pairing.md says how to bring it back.
const RC = window.RC;
const noop = () => {};
const Link = { hosted: false, peer: null, relay: null, relayUp: false, conn: null, code: null, lastMsg: 0 };
Object.assign(RC, { Link, sendPhone: noop, pushStatus: noop, renderConn: noop, setPhone: noop, startPeer: noop, renderPairing: noop });
})();
