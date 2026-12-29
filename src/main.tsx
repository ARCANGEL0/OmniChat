import '@fontsource-variable/manrope';
import './phone/styles/tokens.css';
import './phone/styles/app.css';
import './phone/styles/conversation.css';
import './phone/styles/navigation.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

// The dev server prints whatever arrives at /__log, so logs from the phone or simulator show up in the terminal.
if (import.meta.env.DEV) forwardConsoleToDevServer();

window.addEventListener('error', event => console.error('[OmniChat] Error:', event.message));
window.addEventListener('unhandledrejection', () => console.error('[OmniChat] Unhandled rejection'));

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);

function forwardConsoleToDevServer() {
  for (const [method, tag] of [['log', 'log'], ['warn', 'warn'], ['error', 'err']] as const) {
    const print = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      if (method === 'log' && isDemoAudioFrame(args)) return;
      print(...args);
      const time = new Date().toISOString().slice(11, 23);
      void fetch('/__log', { method: 'POST', body: `[${time}] ${tag} ${args.map(describe).join(' ')}` }).catch(() => undefined);
    };
  }
}

// The demo's fake microphone logs every audio frame; that would drown everything else.
function isDemoAudioFrame(args: unknown[]): boolean {
  const first = args[0];
  return import.meta.env.VITE_OMNICHAT_DEMO === '1' && typeof first === 'string' && first.includes('EvenHub event:') && first.includes('"audioPcm"');
}

function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
