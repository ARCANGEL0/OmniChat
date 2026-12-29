import { afterAll, describe, expect, it } from 'bun:test';
import { Beeper } from '../src/beeper';
import { fakeBeeper } from './fakes';

const server = fakeBeeper('good-token');
afterAll(() => server.stop());

describe('Beeper status', () => {
  it('is ok with a working token', async () => {
    expect(await new Beeper(server.url, () => 'good-token').status()).toBe('ok');
  });

  it('is signed out when the token was revoked, even though /v1/info still answers', async () => {
    expect(await new Beeper(server.url, () => 'revoked-token').status()).toBe('signed-out');
  });

  it('is signed out without a token, and unreachable when Beeper is not running', async () => {
    expect(await new Beeper(server.url, () => undefined).status()).toBe('signed-out');
    expect(await new Beeper('http://127.0.0.1:9', () => 'good-token').status()).toBe('unreachable');
  });
});
