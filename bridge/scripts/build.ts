// Compiles the Bridge into one executable per platform under dist/.
// Usage: bun scripts/build.ts [target ...]
import { mkdirSync } from 'node:fs';

const targets: Record<string, string> = {
  'bun-darwin-arm64': 'omnichat-bridge-macos-arm64',
  'bun-darwin-x64': 'omnichat-bridge-macos-x64',
  'bun-windows-x64': 'omnichat-bridge-windows-x64.exe',
  'bun-linux-x64': 'omnichat-bridge-linux-x64',
  'bun-linux-arm64': 'omnichat-bridge-linux-arm64',
};

const wanted = process.argv.slice(2);
mkdirSync('dist', { recursive: true });
for (const [target, file] of Object.entries(targets)) {
  if (wanted.length && !wanted.includes(target)) continue;
  const build = Bun.spawnSync(['bun', 'build', 'src/main.ts', '--compile', '--minify', `--target=${target}`, `--outfile=dist/${file}`], { stdout: 'inherit', stderr: 'inherit' });
  if (build.exitCode !== 0) process.exit(build.exitCode ?? 1);
}
