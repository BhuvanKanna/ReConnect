// Camera auto-framing (RC.CamFrame): pure helpers shared by the browser (js/camera.js, js/eyetrack.js,
// js/camtrack.js) and the Node tests (tests/camframe.test.js). No DOM.
//
// Some laptop cameras crop and zoom the picture onto the face by themselves. On Windows this is Windows Studio
// Effects "Automatic framing" (Surface Pro and other laptops with an AI chip); Apple's Center Stage does the same
// on some Macs and iPads. It happens inside the camera driver, before the browser gets the picture, so the
// page cannot switch it off the normal way. That is bad for ReConnect: the camera follows the face and the arm,
// hand or leg being trained drops out of the picture.
//
// What the page can do:
// 1. Ask the browser to turn framing off. The draft web standard has a `faceFraming` camera setting; a browser
//    that reports it (Chrome only behind a developer flag in late 2026) gets `faceFraming: false`. Everywhere
//    else this does nothing, harmlessly.
// 2. Notice it. When the body part being trained has been out of view for a few seconds while the face is still
//    seen (or, for hand-only exercises, while nothing is seen), tell the patient how to turn framing off.

((root) => {
"use strict";

// The settings to apply to a camera track so the browser does not crop onto the face, or null when the browser
// gives no control. `caps` is track.getCapabilities().
function noFraming(caps) {
  if (!caps || !Array.isArray(caps.faceFraming)) return null;
  return caps.faceFraming.includes(false) ? { faceFraming: false } : null;
}

// Ask once, never throw. Returns "off" (the browser turned it off), "on" (framing on and the browser cannot turn
// it off), or "unknown" (the browser says nothing about framing: the usual case).
async function turnOff(track) {
  if (!track || typeof track.getCapabilities !== "function") return "unknown";
  let caps; try { caps = track.getCapabilities(); } catch (_) { return "unknown"; }
  const want = noFraming(caps);
  if (want) { try { await track.applyConstraints({ advanced: [want] }); } catch (_) {} }
  let s = {}; try { s = track.getSettings ? track.getSettings() : {}; } catch (_) {}
  if (s.faceFraming === false) return "off";
  if (s.faceFraming === true) return "on";
  return "unknown";
}

// Which system the computer runs, for the wording of the tip. `nav` is navigator (or a stand-in in tests).
function platform(nav) {
  const p = ((nav && nav.userAgentData && nav.userAgentData.platform) || (nav && nav.platform) || "") + " " + ((nav && nav.userAgent) || "");
  if (/Windows|Win32|Win64/i.test(p)) return "windows";
  if (/iPad|iPhone|iPod/i.test(p)) return "ios";
  if (/Mac/i.test(p)) return "mac";
  return "other";
}

// The words to show. Short: the patient reads it in the small camera window.
const TIPS = {
  windows: "Your camera may be zooming in on your face. To turn it off: Windows Settings > Bluetooth & devices > Cameras > your camera > turn off Automatic framing. Then step back so the camera sees {what}.",
  mac: "Your camera may be zooming in on your face. Turn off Center Stage in the Control Center (Video Effects), then step back so the camera sees {what}.",
  ios: "Your camera may be zooming in on your face. Turn off Center Stage in the Control Center (Video Effects), then step back so the camera sees {what}.",
  other: "Your camera may be zooming in on your face. Turn off any automatic framing in your camera settings, then step back so the camera sees {what}.",
};
const tip = (plat, what) => (TIPS[plat] || TIPS.other).replace("{what}", what || "you");

// Watches the readings and says when to show the tip. update() is called with each reading:
//   t: seconds, face: the face is seen (true / false, or null when the face is not measured: hand-only exercises),
//   part: the body part being trained is seen.
// Returns true while the tip should show. It shows after `after` seconds of the face seen without the part (or
// of nothing at all when the face is not measured), and stays up until the part has been seen for `clear`
// seconds, so it does not flicker. Once dismissed it stays away for this exercise.
function watch({ after = 4, clear = 2 } = {}) {
  let since = null, seenSince = null, showing = false, dismissed = false;
  return {
    update(t, { face = null, part = false } = {}) {
      if (part) {
        since = null;
        if (seenSince == null) seenSince = t;
        if (showing && t - seenSince >= clear) showing = false;
        return showing && !dismissed;
      }
      seenSince = null;
      const suspect = face === true || face === null; // face seen, limb missing: the picture is cropped onto the face
      if (!suspect) { since = null; return showing && !dismissed; }
      if (since == null) since = t;
      if (t - since >= after) showing = true;
      return showing && !dismissed;
    },
    dismiss() { dismissed = true; showing = false; },
    get showing() { return showing && !dismissed; },
  };
}

// The face counts as seen when the nose and both eyes are (MediaPipe Pose points 0, 2 and 5).
const faceSeen = (lm, minVis = 0.5) => !!(lm && [0, 2, 5].every((i) => lm[i] && (lm[i].v == null ? 1 : lm[i].v) >= minVis));

const api = { noFraming, turnOff, platform, tip, TIPS, watch, faceSeen };
if (typeof module === "object" && module.exports) module.exports = api;
else (root.RC = root.RC || {}).CamFrame = api;
})(typeof window !== "undefined" ? window : globalThis);
