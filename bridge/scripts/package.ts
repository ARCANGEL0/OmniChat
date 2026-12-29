// Builds the Bridge for one OS and packs it the way people download it, into release/.
// Usage: bun scripts/package.ts macos|windows|linux
// macOS has to run on a Mac: the app is signed (ad-hoc) and zipped with ditto there.
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../package.json';

const os = process.argv[2];
const version = pkg.version;
rmSync('release', { recursive: true, force: true });
mkdirSync('release', { recursive: true });

function run(...command: string[]): void {
  const result = Bun.spawnSync(command, { stdout: 'inherit', stderr: 'inherit' });
  if (result.exitCode !== 0) throw new Error(`${command.join(' ')} failed`);
}

function compile(target: string, outfile: string): void {
  run('bun', 'build', 'src/main.ts', '--compile', '--minify', `--target=${target}`, `--outfile=${outfile}`);
}

if (os === 'linux') {
  for (const [arch, target] of [['x64', 'bun-linux-x64'], ['arm64', 'bun-linux-arm64']]) {
    const folder = join('build', `linux-${arch}`);
    rmSync(folder, { recursive: true, force: true });
    compile(target, join(folder, 'omnichat-bridge'));
    run('tar', '-czf', `release/OmniChat-Bridge-Linux-${arch}.tar.gz`, '-C', folder, 'omnichat-bridge');
  }
} else if (os === 'windows') {
  compile('bun-windows-x64', 'release/OmniChat-Bridge-Windows.exe');
} else if (os === 'macos') {
  for (const [label, target] of [['Apple-Silicon', 'bun-darwin-arm64'], ['Intel', 'bun-darwin-x64']]) {
    const app = join('build', `macos-${label}`, 'OmniChat Bridge.app');
    rmSync(join('build', `macos-${label}`), { recursive: true, force: true });
    mkdirSync(join(app, 'Contents', 'MacOS'), { recursive: true });
    const binary = join(app, 'Contents', 'MacOS', 'omnichat-bridge');
    compile(target, binary);
    chmodSync(binary, 0o755);
    // No Dock icon: the Bridge runs in the background and shows itself as a page in the browser.
    writeFileSync(join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>OmniChat Bridge</string>
  <key>CFBundleDisplayName</key><string>OmniChat Bridge</string>
  <key>CFBundleIdentifier</key><string>com.arcxlo.omnichat.bridge</string>
  <key>CFBundleExecutable</key><string>omnichat-bridge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
`);
    // Apple silicon won't run an unsigned program at all; an ad-hoc signature is enough for that.
    run('codesign', '--force', '--deep', '--sign', '-', app);
    run('ditto', '-c', '-k', '--keepParent', app, `release/OmniChat-Bridge-macOS-${label}.zip`);
  }
} else {
  console.error('Usage: bun scripts/package.ts macos|windows|linux');
  process.exit(1);
}
