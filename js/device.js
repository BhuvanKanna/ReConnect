// What kind of device this is (RC.device), read once at load. Loaded right after js/core.js so every later script
// can ask. A phone or tablet (touch is its main pointer) runs the whole site by itself: its front camera for the
// movement exercises, touch where a computer uses the mouse (js/mobile.js has the phone-only behaviour).
//   RC.device.touch   the main pointer is a finger (phones and tablets)
//   RC.device.phone   a touch device with a small screen (the shorter side under 600 CSS pixels)
//   RC.device.name    "phone", "tablet" or "computer", for words like "Video stays on this phone"
//   RC.device.app     "ios" or "android" inside the ReConnect phone app (mobile/), "" on the website
//   RC.device.camBlocked  what to tell someone who turned the camera down, for where they are
// The <html> element gets the classes "touch" and "phone" so CSS can follow too.
(() => {
"use strict";
const RC = (window.RC = window.RC || {});
const mq = (q) => !!(window.matchMedia && matchMedia(q).matches);
const touch = mq("(pointer: coarse)");
const short = Math.min(screen.width || innerWidth, screen.height || innerHeight);
const phone = touch && short < 600;
RC.device = { touch, phone, name: phone ? "phone" : touch ? "tablet" : "computer" };
RC.device.here = "this " + RC.device.name;
const N = window.RCNative;
RC.device.app = N && N.native ? N.platform : "";
RC.device.camBlocked = RC.device.app === "ios" ? "Camera blocked: turn it on in Settings > ReConnect > Camera"
  : RC.device.app === "android" ? "Camera blocked: turn it on in Settings > Apps > ReConnect > Permissions"
  : touch ? "Camera blocked: allow it in your browser's settings" : "Camera blocked: allow it in the address bar";
document.documentElement.classList.toggle("touch", touch);
document.documentElement.classList.toggle("phone", phone);
})();
