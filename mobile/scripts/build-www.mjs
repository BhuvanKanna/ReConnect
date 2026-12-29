// Builds mobile/www, the files packaged inside the ReConnect app, from the website's own files.
// Run from mobile/: `npm run build` (or `npm run sync` to also copy them into the iOS and Android projects).
//
// - The app opens straight into app.html (sign-in, patient and provider portals, exercises).
// - Its <script> tags are replaced by native/boot.js, which reads the sign-in token from secure storage
//   first and then loads the same scripts in the same order (see native/boot.js).
// - A Content-Security-Policy limits the app to its own files and the accounts server.
// - The computer-only tracking models are left out: phones and tablets use the "full" pose model and no
//   RTMPose (js/camtrack.js), which keeps the download about 80 MB smaller.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const MOBILE = join(here, "..");
const ROOT = join(MOBILE, "..");
const OUT = join(MOBILE, "www");

export const API = "https://api.reconnectrehab.app";
export const CSP = [
  "default-src 'self'",
  // 'unsafe-eval': the tracking workers load MediaPipe's bundle with new Function (js/pose-worker.js), and
  // some web views apply the page's policy to its workers. Only the app's own files can run.
  "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  `connect-src 'self' ${API} blob: data:`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'none'",
].join("; ");

// Copied as they are. Paths are relative to the repo root.
const COPY = ["css", "js", "fonts", "brand", "vendor", "LICENSE"];
// Left out of the app (computer only, or not needed).
const SKIP = [
  "vendor/mediapipe/pose_landmarker_heavy.task",
  "vendor/rtmpose",
  "vendor/ort",
];
const skipped = (p) => SKIP.some((s) => p === s || p.startsWith(s + "/"));

export function rewriteApp(html) {
  const srcs = [];
  const out = html.replace(/[ \t]*<script\s+src="([^"]+)"\s*><\/script>\s*\n?/g, (_, src) => { srcs.push(src); return ""; });
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(out)) throw new Error("app.html has an inline <script>: the app's policy would block it");
  if (!srcs.includes("js/core.js")) throw new Error("app.html no longer loads js/core.js");
  const list = ["native/shims.js"];
  for (const s of srcs) { list.push(s); if (s === "js/core.js") list.push("native/store.js"); }
  const head =
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">\n` +
    `<script src="native/capacitor.js"></script>\n<script src="native/boot.js"></script>\n` +
    `<link rel="stylesheet" href="native/app.css">\n`;
  const page = out.replace(/(<meta charset="utf-8">\n?)/i, `$1${head}`);
  if (page === out) throw new Error("app.html has no <meta charset=\"utf-8\">");
  return { page, list };
}

export function build() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const c of COPY) {
    cpSync(join(ROOT, c), join(OUT, c), {
      recursive: true,
      filter: (src) => {
        const rel = relative(ROOT, src).split(sep).join("/");
        return !skipped(rel) && !/(^|\/)(\.DS_Store|README\.md)$/.test(rel);
      },
    });
  }
  const { page, list } = rewriteApp(readFileSync(join(ROOT, "app.html"), "utf8"));
  writeFileSync(join(OUT, "app.html"), page);
  mkdirSync(join(OUT, "native"), { recursive: true });
  cpSync(join(MOBILE, "node_modules/@capacitor/core/dist/capacitor.js"), join(OUT, "native/capacitor.js"));
  for (const f of ["store.js", "shims.js", "app.css"]) cpSync(join(MOBILE, "native", f), join(OUT, "native", f));
  const boot = readFileSync(join(MOBILE, "native/boot.js"), "utf8").replace(/\/\*SCRIPTS\*\/\[\]\/\*END\*\//, JSON.stringify(list));
  if (!boot.includes(JSON.stringify(list))) throw new Error("native/boot.js lost its SCRIPTS marker");
  writeFileSync(join(OUT, "native/boot.js"), boot);
  // The app starts at index.html: go straight to the app (the website's home page isn't part of the app).
  writeFileSync(join(OUT, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8">\n` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'">\n` +
    `<meta http-equiv="refresh" content="0; url=app.html"><title>ReConnect</title></head>` +
    `<body style="background:#f4f2ec"></body></html>\n`);
  for (const s of list) if (!existsSync(join(OUT, s.split("?")[0]))) throw new Error("missing script in the app: " + s);
  return { list, size: du(OUT) };
}

function du(p) { const st = statSync(p); return st.isDirectory() ? readdirSync(p).reduce((a, f) => a + du(join(p, f)), 0) : st.size; }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { list, size } = build();
  console.log(`mobile/www: ${list.length} scripts, ${(size / 1048576).toFixed(1)} MB`);
}
