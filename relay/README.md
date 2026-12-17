# ReConnect relay

A small Cloudflare Worker that passes messages between the computer and the phone. With it, pairing
works across any two networks (phone on mobile data, computer on school or clinic Wi-Fi), because
both devices only make an ordinary secure WebSocket connection to the relay. It runs on the Workers
free plan, with no card needed.

## Deploy (about 5 minutes, once)

1. Make a free Cloudflare account at <https://dash.cloudflare.com/sign-up>.
2. From this folder:

   ```bash
   npm install
   npx wrangler login      # opens the browser to sign in
   npx wrangler deploy
   ```

   The last line prints the relay's address, like `https://reconnect-relay.<you>.workers.dev`.
   Opening that address in a browser should say "ReConnect relay is running."
3. Put that address in `../js/config.js`:

   ```js
   window.MEND_RELAY_URL = window.MEND_RELAY_URL || "https://reconnect-relay.<you>.workers.dev";
   ```

4. Publish the site again (commit and push for GitHub Pages).

Optional: to stop other sites from using your free allowance, set `ALLOWED_ORIGINS` in
`wrangler.jsonc` to your site's origin (for example `"https://yourname.github.io"`) and deploy again.
`.dev.vars` turns that check off for `wrangler dev`, so local tests from localhost still work.

## Accounts database (sign in on any device)

The same Worker also serves the accounts API (`src/api.js`, under `/api/`): provider accounts (email +
password), patient accounts (username + password), each provider's patient list and new sign-ups, plans
and sessions, stored in a Cloudflare D1 database (free plan). Set it up once, from this folder:

```bash
npm install
npx wrangler login                                   # the Cloudflare account that owns the relay
npx wrangler d1 create reconnect                     # prints a database_id
#   paste that database_id into wrangler.jsonc (d1_databases), replacing the zeros
npx wrangler d1 migrations apply reconnect --remote  # creates the tables
npx wrangler deploy
```

Make the facilities (each prints its join code; give the codes to the clinics):

```bash
node scripts/facility.mjs add "ReConnect Test"
node scripts/facility.mjs list                       # every facility, its code, how many have joined
node scripts/facility.mjs newcode <facility id>      # replace a leaked code (people already in stay in)
node scripts/facility.mjs rename <facility id> "New name"
```

Add `--local` to any of these to use the `wrangler dev` database instead.

Then turn it on for the site in `../js/config.js`:

```js
window.MEND_API_URL = window.MEND_API_URL ?? window.MEND_RELAY_URL;
```

and push. Until then the site runs in local mode (accounts in each browser only). Note that
`wrangler deploy` needs the real `database_id`, so the relay can't be redeployed until the database exists.

- Passwords: the browser stretches the password (PBKDF2, 100,000 rounds, salted with role and login
  name) and the server hashes that again with a per-account salt, because the free plan allows about
  10 ms of CPU per request. Sign-in tokens are random; only their SHA-256 is stored; they last 60 days.
- Every provider and patient belongs to one facility, joined with its code. A provider sees and can change
  only the patients at their facility. A provider who sets a new password for a patient signs that patient
  out everywhere.
- Wrong guesses: 8 wrong passwords for one login (or 40 from one address) lock sign-in for 15 minutes; 20
  wrong facility codes from one address do the same for codes. Counts are in the `attempts` table.

### Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), make (or pick) a project, then
   **APIs & Services → OAuth consent screen**: External, app name ReConnect, your email; publish it.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**: type **Web application**,
   Authorised JavaScript origins `https://bhuvankanna.github.io` and `http://localhost:8000`. No redirect URI.
3. Copy the client ID (`....apps.googleusercontent.com`; it is public, not a secret) into both
   `GOOGLE_CLIENT_ID` in `wrangler.jsonc` and `MEND_GOOGLE_CLIENT_ID` in `../js/config.js`, deploy, and push.

The browser shows Google's button and gets a signed ID token; the Worker checks it against Google's public
keys, the client ID, the issuer and the expiry. `GOOGLE_JWKS` is only for the local tests (it swaps in a
test key) and must never be set on the live Worker.
- Schema changes go in a new file in `migrations/` (`0002_....sql`), applied with
  `npx wrangler d1 migrations apply reconnect --remote` (and `--local` for testing).
- Test locally: `npx wrangler d1 migrations apply reconnect --local`, then `node ../tests/api_test.mjs` and
  `python ../tests/cloud_test.py` (each starts its own `wrangler dev`).
- This is a student prototype: Cloudflare D1 is not a HIPAA-covered service. Use test accounts, not real
  patient health information.

## Free plan limits

The free plan resets daily. One hour of play uses roughly 4,500 requests and 450 GB-s of Durable
Object time, so the daily allowance covers about 20 hours of play in total. If it runs out, you are
not charged: the relay stops answering until the next day, and the phone falls back to the direct
link, which still works on a shared network.

## How it works

- One Durable Object ("Room") per 6-digit pairing code.
- The computer connects as `host` with a per-tab key. The same tab reconnecting (after sleep or a
  network change) gets its code back. A different computer that picks a code already in use is told
  it's taken and picks another.
- The phone connects as `phone`. If no computer is on that code, it's told so right away. A new
  phone takes over from the previous one, the same as with the direct link.
- Every other message is forwarded unchanged. Control messages start with `_`, and only the relay
  sends them: `_ready`, `_taken`, `_nohost`, `_join`, `_leave`, `_bye`, plus `_kick` from the computer.

## Local testing

```bash
npx wrangler dev                                                     # relay on http://127.0.0.1:8787
python ../tests/smoke_test.py --relay http://127.0.0.1:8787 --relay-only
```

`--relay-only` blocks PeerJS, so a pass means pairing really went through the relay.
