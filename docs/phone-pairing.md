# Phone pairing (taken out of the site, Dec 2026)

Until Dec 2026 a phone could pair with the computer by QR code and act as a tilt controller or tap pad. The
webcam and the mouse now cover every exercise, so pairing was removed from the site (Bhuvan's call, Dec 24
2026). Nothing was lost: the last version with pairing is the branch **`phone-pairing-archive`** (commit
810c9dc), and the accounts server still has the phone relay (`relay/src/index.js`, `/ws`, the `Room` Durable
Object), which no page uses now.

## What was taken out

| File | What it did |
| --- | --- |
| `phone.html` | The phone's page: asks for motion permission, sends tilt and taps, shows the tap pad and status |
| `js/link.js` | Computer side of pairing (now a stub with the same names, all no-ops) |
| `js/relay.js` | WebSocket client for the Cloudflare relay (`MendRelay.host` / `MendRelay.phone`) |
| `js/phonecam.js` | Parked phone-as-second-camera mode (`phone.html?role=camera`) |
| `camera.html`, `js/camlab.js`, `docs/camera-lab.md` | Camera lab: camera vs phone vs fused readings (it paired a phone too) |
| `vendor/peerjs.min.js`, `vendor/peerjs.LICENSE`, `vendor/qrcode.js` | PeerJS 1.5.4 (direct WebRTC link) and the QR code generator |
| `app.html` | The **Connect your device** button and the pairing drawer (QR, code, "Use the mouse" toggle) |
| `js/app.js` | Starting pairing (`PHONE` flag, `startPeer()`), the drawer's open and close handlers |

Kept on purpose: `js/input.js` and `js/orient.js` (phone angles), the phone paths in `js/engine.js` and the
games (tap pads, `Input.mode === "phone"`), `js/fusion.js` and `js/imu.js` (unit-tested), and the relay's
`/ws` route. With the stub they never run.

## Bringing it back

```bash
git fetch origin phone-pairing-archive
git checkout origin/phone-pairing-archive -- phone.html js/link.js js/relay.js js/phonecam.js \
  camera.html js/camlab.js docs/camera-lab.md vendor/peerjs.min.js vendor/peerjs.LICENSE vendor/qrcode.js
```

Then by hand (the archive's versions of these files also hold later changes, so copy only these parts):

1. `app.html`: put back the three script tags before `js/config.js` / after it (`vendor/peerjs.min.js`,
   `vendor/qrcode.js`, `js/relay.js`), and the `#conn` button and `#pairDrawer` block in the header
   (`git show origin/phone-pairing-archive:app.html`).
2. `js/app.js`: put back the boot lines (`const PHONE = true;`, `Link.hosted = ...`, `$("pHosted")...`,
   `if (Link.hosted && PHONE) startPeer(); renderConn();`), the `$("conn").hidden` line in `renderRole()`,
   and the `setDrawer` handlers.
3. `_headers`: add `wss://api.reconnectrehab.app wss://reconnect-relay.bhuvan-kanna14.workers.dev https://0.peerjs.com wss://0.peerjs.com`
   to `connect-src`, the sha256 of `phone.html`'s inline script to `script-src` (command in `site/README.md`),
   and `accelerometer=(self), gyroscope=(self), magnetometer=(self)` to `Permissions-Policy`.
4. Run `python tests/smoke_test.py` (it pairs a simulated phone when the `#conn` button is visible).

Phone motion sensors need https, so test with a real phone on the deployed site.
