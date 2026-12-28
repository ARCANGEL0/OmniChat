import { afterAll, describe, expect, it } from 'bun:test';
import { startSignIn } from '../src/signin';
import { fakeBeeper } from './fakes';

const beeper = fakeBeeper('token');
afterAll(() => beeper.stop());
const redirect = 'http://127.0.0.1:23380/callback';

describe('Beeper sign-in', () => {
  it('registers the Bridge, sends the user to Beeper and trades the code for a token', async () => {
    const signIn = await startSignIn(beeper.url, redirect);
    const url = new URL(signIn.url);
    expect(url.pathname).toBe('/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('registered-client');
    expect(url.searchParams.get('redirect_uri')).toBe(redirect);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(signIn.state).toBe(url.searchParams.get('state')!);
    expect(await signIn.finish('good-code')).toEqual({ token: 'token', clientId: 'registered-client' });
  });

  it('reuses a client it registered before', async () => {
    const signIn = await startSignIn(beeper.url, redirect, 'saved-client');
    expect(new URL(signIn.url).searchParams.get('client_id')).toBe('saved-client');
  });

  it('fails clearly when Beeper refuses the code', async () => {
    const signIn = await startSignIn(beeper.url, redirect);
    await expect(signIn.finish('bad-code')).rejects.toThrow(/sign-in/i);
  });
});
