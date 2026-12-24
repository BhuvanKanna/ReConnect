// ReConnect website. Cloudflare serves the repo's files itself; this script only answers for the three
// files over the 25 MiB per-file limit (listed in run_worker_first in wrangler.jsonc), from the R2
// bucket "reconnect-big-files", at the same address, so the app needs no change. The bucket fills itself.
const TYPES = { task: "application/octet-stream", onnx: "application/octet-stream", wasm: "application/wasm" };
// Where a big file comes from the first time it is asked for (public repo). To replace one, put the new
// file on main and delete the old object from the bucket.
const SOURCE = "https://raw.githubusercontent.com/BhuvanKanna/ReConnect/main/";
const BIG = new Set([
  "/vendor/mediapipe/pose_landmarker_heavy.task",
  "/vendor/rtmpose/rtmpose-m-body7-256x192.onnx",
  "/vendor/ort/ort-wasm-simd-threaded.jsep.wasm",
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    // www.reconnectrehab.app -> reconnectrehab.app, one address for everyone (sign-ins live per address).
    if (url.hostname.startsWith("www.")) { url.hostname = url.hostname.slice(4); return Response.redirect(url.href, 301); }
    if (!BIG.has(path)) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    if (!env.BIG) return new Response("Not found", { status: 404 });
    const key = path.slice(1);
    let obj = await env.BIG.get(key, { range: request.headers, onlyIf: request.headers });
    if (!obj) {
      // First request after a deploy: copy the file from the repo's main branch into R2 once.
      const src = await fetch(SOURCE + key);
      if (!src.ok) return new Response("Not found", { status: 404 });
      await env.BIG.put(key, await src.arrayBuffer());
      obj = await env.BIG.get(key, { range: request.headers, onlyIf: request.headers });
      if (!obj) return new Response("Not found", { status: 404 });
    }
    const h = new Headers();
    obj.writeHttpMetadata(h);
    h.set("Content-Type", TYPES[path.split(".").pop()]);
    h.set("ETag", obj.httpEtag);
    h.set("Cache-Control", "public, max-age=604800");
    h.set("Accept-Ranges", "bytes");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    if (!("body" in obj)) return new Response(null, { status: 304, headers: h }); // If-None-Match matched
    let status = 200;
    if (obj.range && request.headers.get("Range")) {
      const off = obj.range.offset ?? obj.size - obj.range.suffix, len = obj.range.length ?? obj.size - off;
      h.set("Content-Range", `bytes ${off}-${off + len - 1}/${obj.size}`);
      h.set("Content-Length", String(len));
      status = 206;
    } else h.set("Content-Length", String(obj.size));
    return new Response(request.method === "HEAD" ? null : obj.body, { status, headers: h });
  },
};
