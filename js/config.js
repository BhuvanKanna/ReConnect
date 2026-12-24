// Address of your deployed relay (see relay/README.md), e.g.
// "https://reconnect-relay.yourname.workers.dev". Leave empty to pair only through the
// direct PeerJS link, which usually works only when both devices share a network.
// On the reconnectrehab.app site the same Worker answers at api.reconnectrehab.app (relay/wrangler.jsonc routes);
// everywhere else (GitHub Pages, localhost) it is the workers.dev address.
window.MEND_RELAY_URL = window.MEND_RELAY_URL || (/(^|\.)reconnectrehab\.app$/.test(location.hostname)
  ? "https://api.reconnectrehab.app" : "https://reconnect-relay.bhuvan-kanna14.workers.dev");

// Accounts server (the same Worker, with its D1 database; see relay/README.md, "Accounts database").
// When set, sign-in and all data go through it, so an account works on any device. Empty = local
// mode: accounts and data stay in this browser only (used by the tests, and until the server is live).
// After deploying, set it to the relay address above, e.g.:
//   window.MEND_API_URL = window.MEND_API_URL ?? window.MEND_RELAY_URL;
window.MEND_API_URL = window.MEND_API_URL ?? window.MEND_RELAY_URL;
