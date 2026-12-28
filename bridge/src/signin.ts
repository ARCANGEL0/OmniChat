import { createHash, randomBytes } from 'node:crypto';

export interface SignIn {
  /** Where to send the browser. */
  url: string;
  /** Echoed back to the callback; anything else is someone else's redirect. */
  state: string;
  finish(code: string): Promise<{ token: string; clientId: string }>;
}

interface Metadata {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
}

/** Used when Beeper Desktop doesn't offer client registration. */
const FALLBACK_CLIENT_ID = 'omnichat-bridge';

/**
 * Beeper Desktop's OAuth 2.0 with PKCE, redirecting back to the Bridge's local page.
 * Beeper accepts any http://127.0.0.1 redirect, so no secret or hosted page is needed.
 */
export async function startSignIn(beeperUrl: string, redirectUri: string, clientId?: string): Promise<SignIn> {
  const metadata = (await (await fetch(`${beeperUrl}/.well-known/oauth-authorization-server`, { signal: AbortSignal.timeout(5_000) })).json()) as Metadata;
  const client = clientId ?? (await register(metadata, redirectUri)) ?? FALLBACK_CLIENT_ID;
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(16).toString('base64url');
  const url = new URL(metadata.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: client,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: 'read write',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();

  return {
    url: url.toString(),
    state,
    async finish(code) {
      const response = await fetch(metadata.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: client, code, redirect_uri: redirectUri, code_verifier: verifier }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await response.json().catch(() => ({}))) as { access_token?: string };
      if (!response.ok || !data.access_token) throw new Error('Beeper did not complete the sign-in');
      return { token: data.access_token, clientId: client };
    },
  };
}

async function register(metadata: Metadata, redirectUri: string): Promise<string | undefined> {
  if (!metadata.registration_endpoint) return undefined;
  const response = await fetch(metadata.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'OmniChat Bridge', redirect_uris: [redirectUri], grant_types: ['authorization_code'], token_endpoint_auth_method: 'none' }),
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return undefined;
  return ((await response.json()) as { client_id?: string }).client_id;
}
