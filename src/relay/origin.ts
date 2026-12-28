/**
 * The relay every OmniChat build talks to. It is whitelisted in app.json, so it can never
 * change once a build pointing at it is published: renaming the Worker or moving it to
 * another Cloudflare account would cut off every installed copy.
 */
export const RELAY_ORIGIN = 'https://omni-relay.arcangelo.net';
