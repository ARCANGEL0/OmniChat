// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('repository', () => {
  it('ships no personal Beeper server: the direct-connect form starts empty', () => {
    const setup = read('src/phone/screens/SetupScreen.tsx');
    expect(setup).toMatch(/initialConfig\?\.baseUrl \?\? ''/);
    expect(setup).toMatch(/initialConfig\?\.token \?\? ''/);
    expect(setup).not.toMatch(/useState\(['"]https?:\/\//);
    expect(read('src/services/beeperClient.ts')).not.toMatch(/DEFAULT_BASE_URL/);
  });

  it('forwards console logs to the dev server only in development', () => {
    expect(read('src/main.tsx')).toMatch(/if \(import\.meta\.env\.DEV\)/);
  });

  it('points Beeper setup to Settings → Integrations', () => {
    const setup = read('src/phone/screens/SetupScreen.tsx');
    for (const content of [setup, read('src/components/Disclaimer.tsx')]) expect(content.replace(/\s+/g, ' ')).toMatch(/Settings → Integrations/);
    expect(setup).toMatch(/Allow connections/);
    expect(setup).toMatch(/Allow sensitive actions/);
  });
});
