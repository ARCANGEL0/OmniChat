// Lists every URL in the built app that isn't on the app.json network whitelist.
// Even Hub review flags those strings even when the app never calls them.
// Usage: npm run build && node scripts/check-urls.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const manifest = JSON.parse(readFileSync('app.json', 'utf8'));
const whitelist = new Set(manifest.permissions.find(permission => permission.name === 'network')?.whitelist ?? []);
// XML namespaces were never flagged in past reviews.
const ignored = new Set(['http://www.w3.org']);
const files = dir => readdirSync(dir).flatMap(name => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

const found = new Map();
for (const file of files('dist')) {
  if (!/\.(js|css|html|json|svg|txt|md|webmanifest)$/.test(file)) continue;
  for (const [url] of readFileSync(file, 'utf8').matchAll(/(?:https?|wss?):\/\/[^"'`\s)<>\\]+/g)) {
    const origin = url.match(/^[a-z]+:\/\/[^/?#:]+(?::\d+)?/i)[0];
    if (whitelist.has(origin) || ignored.has(origin)) continue;
    found.set(origin, [...(found.get(origin) ?? []), file]);
  }
}
for (const [origin, where] of found) console.log(`${origin}  (${[...new Set(where)].join(', ')})`);
console.log(found.size ? `${found.size} origin(s) not on the whitelist` : 'Every URL in dist/ is on the whitelist');
process.exit(found.size ? 1 : 0);
