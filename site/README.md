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
2. **R2 for the big files.** Turn on R2 in the dashboard and make a bucket named `reconnect-big-files`.
   Nothing needs uploading: the first time one of the three big files is asked for, `worker.js` copies it
   from the repo's `main` branch into the bucket.
3. **Deploy the site.** Connect the repo once in the dashboard: Workers & Pages > Create > Import a
   repository > GitHub > `BhuvanKanna/ReConnect`, project name `reconnect-site`, root directory `site`,
   build command empty, deploy command `npx wrangler deploy`. Each push to the production branch then
   deploys to `reconnectrehab.app` (the routes in `wrangler.jsonc`). Or from a computer: `cd site && npx wrangler deploy`.
   Check the home page, a camera exercise and phone pairing there.
4. **Let the site talk to the accounts server.** In `../relay/wrangler.jsonc` add the new origins to
   `ALLOWED_ORIGINS`, comma-separated (keep the GitHub Pages one until the move is done), apply the audit
   migration and deploy the relay:

   ```bash
   cd relay
   npx wrangler d1 migrations apply reconnect --remote   # adds the audit table (0003_audit.sql)
   npx wrangler deploy
   ```
5. **Attach the api. address** (done Dec 24 2026: relay deployed from this branch, migration 0003 applied, `api.reconnectrehab.app` attached). The site's own `routes` are on already. `www.` is a proxied placeholder DNS record (A 192.0.2.0) plus a
   zone redirect rule (Rules > Redirect Rules) that sends it to the bare name; both exist already.
   Uncomment `routes` in `../relay/wrangler.jsonc` (accounts server and phone relay on `api.reconnectrehab.app`), then deploy both.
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
