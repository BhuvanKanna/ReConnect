// Address of your deployed relay (see relay/README.md), e.g.
// "https://reconnect-relay.yourname.workers.dev". Leave empty to pair only through the
// direct PeerJS link, which usually works only when both devices share a network.
window.MEND_RELAY_URL = window.MEND_RELAY_URL || "https://reconnect-relay.bhuvan-kanna14.workers.dev";

// Accounts server (the same Worker, with its D1 database; see relay/README.md, "Accounts database").
// When set, sign-in and all data go through it, so an account works on any device. Empty = local
// mode: accounts and data stay in this browser only (used by the tests, and until the server is live).
// After deploying, set it to the relay address above, e.g.:
//   window.MEND_API_URL = window.MEND_API_URL ?? window.MEND_RELAY_URL;
window.MEND_API_URL = window.MEND_API_URL ?? window.MEND_RELAY_URL;

// Google sign-in ("Continue with Google"): the OAuth client ID from Google Cloud Console, the same value
// as GOOGLE_CLIENT_ID in relay/wrangler.jsonc. Public, not a secret. Empty = no Google button.
window.MEND_GOOGLE_CLIENT_ID = window.MEND_GOOGLE_CLIENT_ID ?? "";
