// Whitelisted in app.json, so this can't change once a build using it is published. The server behind
// it can: the hostname is a Cloudflare Tunnel, so the relay can move machines without a new build.
export const RELAY_ORIGIN = 'https://omni-relay.arcangelo.net';
