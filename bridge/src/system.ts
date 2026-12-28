import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** How to launch this Bridge again: the compiled binary, or bun plus the script when run from source. */
function launchCommand(): string[] {
  const script = process.argv[1];
  return script?.endsWith('.ts') ? [process.execPath, script] : [process.execPath];
}

export function openBrowser(url: string): void {
  const command = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
  try {
    Bun.spawn(command, { stdio: ['ignore', 'ignore', 'ignore'] });
  } catch {
    // No browser to open (a headless box); the URL is printed in the terminal too.
  }
}

/** Starts the Bridge in the background at login, without opening the browser. */
export function setStartAtLogin(enabled: boolean): void {
  const command = [...launchCommand(), '--background'];
  if (process.platform === 'darwin') {
    const file = join(homedir(), 'Library', 'LaunchAgents', 'app.omnichat.bridge.plist');
    if (!enabled) return void rmSync(file, { force: true });
    mkdirSync(join(homedir(), 'Library', 'LaunchAgents'), { recursive: true });
    const args = command.map(part => `<string>${escapeXml(part)}</string>`).join('');
    writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>app.omnichat.bridge</string>
<key>ProgramArguments</key><array>${args}</array>
<key>RunAtLoad</key><true/>
</dict></plist>
`);
  } else if (process.platform === 'win32') {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    const value = command.map(part => `"${part}"`).join(' ');
    Bun.spawnSync(enabled ? ['reg', 'add', key, '/v', 'OmniChat Bridge', '/t', 'REG_SZ', '/d', value, '/f'] : ['reg', 'delete', key, '/v', 'OmniChat Bridge', '/f']);
  } else {
    const dir = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'autostart');
    const file = join(dir, 'omnichat-bridge.desktop');
    if (!enabled) return void rmSync(file, { force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, `[Desktop Entry]\nType=Application\nName=OmniChat Bridge\nExec=${command.map(part => (part.includes(' ') ? `"${part}"` : part)).join(' ')}\nX-GNOME-Autostart-enabled=true\n`);
  }
}

export function startsAtLogin(): boolean {
  if (process.platform === 'darwin') return existsSync(join(homedir(), 'Library', 'LaunchAgents', 'app.omnichat.bridge.plist'));
  if (process.platform === 'win32') {
    return Bun.spawnSync(['reg', 'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'OmniChat Bridge']).exitCode === 0;
  }
  return existsSync(join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'autostart', 'omnichat-bridge.desktop'));
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
