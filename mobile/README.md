# ReConnect phone apps (iPhone, iPad, Android)

The same app as https://reconnectrehab.app/app.html, packaged with [Capacitor](https://capacitorjs.com)
as native apps for the App Store and Google Play. The website itself doesn't change: this folder copies its
files into the apps. Store steps: `store/checklist.md`.

## How it works

- `scripts/build-www.mjs` builds `www/` (git-ignored) from the repo's `app.html`, `js/`, `css/`, `fonts/`,
  `brand/` and `vendor/`, leaving out the computer-only models (heavy pose model, RTMPose, ONNX Runtime).
  The app opens at `app.html`.
- `app.html`'s script tags are replaced by `native/boot.js`, which first reads the sign-in token from secure
  storage (iOS Keychain, this device only; Android Keystore) and then loads the same scripts in the same
  order. `native/store.js` (loaded right after `js/core.js`) keeps `mend.token` there instead of localStorage.
- `native/shims.js`: read aloud through the phone's text-to-speech on Android (its web view has none), and
  keep the screen on with a native plugin.
- `native/app.css`: hides the website-only "ReConnect home" link.
- A Content-Security-Policy limits the app to its own files and `https://api.reconnectrehab.app`.
  Android blocks cleartext traffic, user-added certificates and backups of app data. Nothing secret is in the
  repo or the app.
- The site's `js/device.js` sets `RC.device.app` ("ios", "android" or "") so messages can name the app's
  settings (for example where to turn the camera back on).
- The accounts server must allow the apps' origins (`capacitor://localhost`, `https://localhost`); they are
  in `../relay/wrangler.jsonc` and take effect when the relay is deployed.

## Build

Needs Node 24 (Capacitor 9's tools require it).

```bash
cd mobile
npm ci
npm test                 # www build, token storage, read aloud, keep awake
npm run sync             # build www and copy it into ios/ and android/
```

- **Android** (Windows, macOS or Linux, with Android Studio): `npx cap open android`, or
  `cd android` then `.\gradlew.bat assembleDebug` (PowerShell) for an .apk, `.\gradlew.bat bundleRelease` for
  the Play Store .aab (signed when `android/keystore.properties` exists; see `store/checklist.md`).
- **iPhone/iPad** needs Xcode on a Mac: `npx cap open ios`. Without a Mac, GitHub Actions builds it
  (`.github/workflows/mobile-apps.yml`, "Run workflow"), and with the Apple secrets set it uploads to TestFlight.

After any change to the website's app files, run `npm run sync` again (CI does this on every build).

Version numbers: Android `versionName` in `android/app/build.gradle` and `MARKETING_VERSION` in Xcode
(both 1.0.0 / 1.0); the build numbers come from the CI run number.

## Icons and splash

`npm run assets` draws `assets/*.png` from `../brand/reconnect-icon.svg` (sage mark on the paper colour) and
generates every iOS and Android size. Run it again if the logo changes.

## Tests

- `test/build.test.mjs` (Node): the www build, the token in secure storage (never localStorage), the Android
  read-aloud stand-in and keep-awake.
- `test/www_browser_test.py` (Playwright, run in CI with Chrome): the built app as a phone, under its
  Content-Security-Policy: every script loads, the accounts server address, and the hand and body trackers start
  with a fake camera.
- Not covered by tests: a real phone, a real camera, the Keychain/Keystore themselves. Check those on a phone.
