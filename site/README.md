# ReConnect website on Cloudflare

Today the site is GitHub Pages (`bhuvankanna.github.io/ReConnect`) and the accounts server is the
`reconnect-relay` Worker. This folder moves the site to a Cloudflare Worker that serves the same files,
so it can have its own domain and send security headers (GitHub Pages can't). Nothing here is live until
the steps below are done.

- `wrangler.jsonc`: the site Worker (`reconnect-site`). It publishes the repo root, minus `../.assetsignore`.
- `worker.js`: serves the three files over Cloudflare's 25 MiB per-file limit from R2.
- `../_headers`: HTTPS-only, no framing, camera and motion sensors for this site only, and a
  Content-Security-Policy in report-only mode.

## Moving over (in order)

1. **Domain.** Buy it in the Cloudflare dashboard (Domain Registration > Register Domains). It then
   shows up as a zone in the same account.
2. **R2 for the big files.** Turn on R2 in the dashboard (it asks for a card; three files, ~84 MB, are
   well inside the free 10 GB), make a bucket named `reconnect-big-files`, then from the repo root:

   ```bash
   cd site
   for f in vendor/mediapipe/pose_landmarker_heavy.task vendor/rtmpose/rtmpose-m-body7-256x192.onnx vendor/ort/ort-wasm-simd-threaded.jsep.wasm; do
     npx wrangler r2 object put "reconnect-big-files/$f" --file "../$f" --remote
   done
   ```
   (PowerShell: run the `npx wrangler r2 object put` line once per file.)
3. **Deploy the site.** `cd site && npx wrangler deploy`. It answers on `reconnect-site.<you>.workers.dev`
   first. Check the home page, sign-in, a camera exercise and phone pairing there.
4. **Let the site talk to the accounts server.** In `../relay/wrangler.jsonc` add the new origins to
   `ALLOWED_ORIGINS`, comma-separated (keep the GitHub Pages one until the move is done), apply the audit
   migration and deploy the relay:

   ```bash
   cd relay
   npx wrangler d1 migrations apply reconnect --remote   # adds the audit table (0003_audit.sql)
   npx wrangler deploy
   ```
5. **Attach the domain** (reconnectrehab.app). Once it shows as a zone in the account, uncomment `routes`
   in `wrangler.jsonc` here (site on `reconnectrehab.app`, `www.` redirects to it) and in
   `../relay/wrangler.jsonc` (accounts server and phone relay on `api.reconnectrehab.app`), then deploy both.
   `../js/config.js` already uses `api.reconnectrehab.app` when the page is on that domain, and the relay's
   `ALLOWED_ORIGINS` and `_headers` already list it. Patients and providers sign in once more on the new
   address (sign-ins are kept per address); their data comes back from the accounts server.
6. **Automatic deploys.** Worker > Settings > Builds > connect the GitHub repo, root directory `site`,
   deploy command `npx wrangler deploy`. Pushes to `main` then deploy, and other branches get preview links.
7. **Retire GitHub Pages.** When the new address has worked for a while, point people there and turn off
   Pages (repo Settings > Pages), or replace `index.html` there with a link to the new address.

## Turning the Content-Security-Policy on

Open the site with the browser console open and go through the home page, both sign-ins, a camera
exercise, eye tracking, a 3D exercise and phone pairing. Each line that starts "[Report Only] Refused to"
names something the policy would block: add its source to the right directive in `_headers`. When a full
pass shows none, rename the header to `Content-Security-Policy`.

The inline scripts in `index.html` and `phone.html` are allowed by their hashes. After editing either
one, recompute with:

```bash
python -c "import re,hashlib,base64,sys;s=open(sys.argv[1]).read();[print(\"'sha256-\"+base64.b64encode(hashlib.sha256(m.encode()).digest()).decode()+\"'\") for m in re.findall(r'<script>(.*?)</script>',s,re.S)]" index.html
```
