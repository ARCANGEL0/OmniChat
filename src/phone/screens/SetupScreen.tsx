import { useRef, useState, type ComponentType, type FormEvent } from 'react';
import { OmniChatBrand } from '../components/OmniChatBrand';
import { RELAY_ORIGIN } from '../../relay/origin';
import { createCodeSecret, typedCode } from '../../relay/pairing';
import { QrScanner, type QrScannerProps } from '../components/QrScanner';
import { scanPairingCodeFromPhoto } from '../scanPairingCode';

interface DirectConnect {
  initialConfig?: { baseUrl: string; token: string } | null;
  onConnect(baseUrl: string, token: string): Promise<unknown>;
}

interface SetupScreenProps {
  initialError?: string;
  onPair(code: string): Promise<void>;
  /** Pairing by code: resolves once the computer has typed the code in and answered. */
  onPairByCode(code: string, signal: AbortSignal): Promise<void>;
  onDemo(): Promise<void>;
  createCode?(): string;
  /** Used when the live camera isn't available: one photo through the Even app. */
  scanPhoto?(): Promise<string | undefined>;
  LiveScanner?: ComponentType<QrScannerProps>;
  /** Private builds only: connect straight to a Beeper server URL. */
  direct?: DirectConnect;
}

// The download happens on the computer, so the short address is shown to type or copy there. The link
// opens the same page in Even's in-app browser, to see what it is.
const DOWNLOAD_PAGE = `${RELAY_ORIGIN}/get`;
const DOWNLOAD_ADDRESS = DOWNLOAD_PAGE.replace(/^https:\/\//, '');

const newCode = () => typedCode(createCodeSecret());

export function SetupScreen({ initialError = '', onPair, onPairByCode, onDemo, scanPhoto = scanPairingCodeFromPhoto, LiveScanner = QrScanner, createCode = newCode, direct }: SetupScreenProps) {
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState<'scan' | 'code' | 'demo' | null>(null);
  const [shownCode, setShownCode] = useState('');
  const cancelRef = useRef<AbortController | null>(null);
  const [error, setError] = useState(direct?.initialConfig ? '' : initialError);
  const [copied, setCopied] = useState(false);
  const [showDirect, setShowDirect] = useState(Boolean(direct?.initialConfig));
  const addressRef = useRef<HTMLTextAreaElement>(null);

  async function run(kind: 'scan' | 'code' | 'demo', action: () => Promise<void>) {
    setPending(kind);
    setError('');
    try {
      await action();
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError(reason instanceof Error ? reason.message : 'Pairing failed. Try again.');
      }
    } finally {
      setPending(null);
      setShownCode('');
    }
  }

  const pairScanned = (code: string) => {
    setScanning(false);
    void run('scan', () => onPair(code));
  };

  const scanWithPhoto = () => run('scan', async () => {
    setScanning(false);
    const scanned = await scanPhoto();
    if (!scanned) throw new Error('No pairing code found. Hold the phone steady with the whole code in view.');
    await onPair(scanned);
  });

  const pairByCode = () => run('code', () => {
    const code = createCode();
    const cancel = new AbortController();
    cancelRef.current = cancel;
    setShownCode(code);
    return onPairByCode(code, cancel.signal);
  });

  function copyAddress() {
    // navigator.clipboard doesn't copy in the Even app's WebView; a selected textarea does.
    const field = addressRef.current;
    if (!field) return;
    field.select();
    setCopied(document.execCommand('copy'));
  }

  return (
    <main className="setup-shell">
      <section className="setup-intro" aria-labelledby="omnichat-title">
        <OmniChatBrand />
        <h1 id="omnichat-title">Every network, in its own place.</h1>
        <p>Read and reply to your Beeper chats from your phone and Even G2. Your messages stay between your phone and your computer.</p>
      </section>

      <section className="setup-panel" aria-labelledby="connect-title">
        <h2 id="connect-title">Connect your computer</h2>
        <ol className="setup-steps">
          <li><span>On the computer that runs <strong>Beeper Desktop</strong>, turn on <strong>Settings → Integrations → Allow connections</strong>.</span></li>
          <li>
            <span>On that computer, open this address in a browser to download <strong>OmniChat Bridge</strong>:
              <textarea ref={addressRef} className="setup-address" readOnly rows={1} value={DOWNLOAD_ADDRESS} aria-label="Download address" onFocus={event => event.target.select()} />
              <span className="setup-address-actions">
                <button type="button" className="quiet-button" onClick={copyAddress}>{copied ? 'Copied' : 'Copy address'}</button>
                <a className="quiet-button" href={DOWNLOAD_PAGE} target="_blank" rel="noreferrer">Open download page</a>
              </span>
              <span className="setup-step-after">Then extract the zip and run <strong>server.py</strong> (or double-click <strong>Start OmniChat Bridge</strong>).</span>
            </span>
          </li>
          <li><span>In the Bridge, sign in to Beeper, then choose the same way to pair as here.</span></li>
        </ol>
        {scanning ? (
          <LiveScanner onCode={pairScanned} onUnavailable={() => void scanWithPhoto()} onCancel={() => setScanning(false)} />
        ) : shownCode ? (
          <div className="setup-form">
            <p className="setup-code-hint">In OmniChat Bridge choose <strong>Pair by code</strong>, then type:</p>
            <p className="setup-code" aria-label="Pairing code">
              <span>{shownCode.slice(0, 14)}</span>
              <span>{shownCode.slice(15)}</span>
            </p>
            <p className="setup-footnote" role="status">Waiting for your computer…</p>
            <div className="form-actions">
              <button type="button" className="quiet-button" onClick={() => cancelRef.current?.abort()}>Cancel</button>
            </div>
          </div>
        ) : (
          <div className="form-actions">
            <button type="button" className="primary-button wide" onClick={() => { setError(''); setScanning(true); }} disabled={pending !== null}>{pending === 'scan' ? 'Connecting…' : 'Scan QR code'}</button>
            <button type="button" className="secondary-button" onClick={() => void pairByCode()} disabled={pending !== null}>Pair with a code</button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <p className="setup-footnote">Messages are encrypted between your phone and your computer. The relay that connects them can’t read them.</p>
      </section>

      <section className="setup-panel" aria-labelledby="demo-title">
        <h2 id="demo-title">Just looking?</h2>
        <p className="setup-footnote">Try OmniChat with sample chats on your phone and glasses. Nothing is sent anywhere.</p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => void run('demo', onDemo)} disabled={pending !== null}>{pending === 'demo' ? 'Opening the demo…' : 'Try the demo'}</button>
        </div>
      </section>

      {direct && (showDirect
        ? <DirectConnectPanel {...direct} initialError={initialError} />
        : <button type="button" className="quiet-button" onClick={() => setShowDirect(true)}>Connect to a Beeper server directly</button>)}
    </main>
  );
}

/** The original setup: a Beeper Desktop URL and an approved-connection token. */
function DirectConnectPanel({ initialConfig, onConnect, initialError }: DirectConnect & { initialError: string }) {
  const [baseUrl, setBaseUrl] = useState(initialConfig?.baseUrl ?? '');
  const [token, setToken] = useState(initialConfig?.token ?? '');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(initialConfig ? initialError : '');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await onConnect(baseUrl.trim(), token.trim());
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Connection failed';
      setError(token ? message.split(token).join('[hidden]') : message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="setup-panel" aria-labelledby="direct-title">
      <h2 id="direct-title">Connect directly</h2>
      <ol className="setup-steps">
        <li><span>Open <strong>Settings → Integrations</strong> and turn on <strong>Allow connections</strong>.</span></li>
        <li><span>Under <strong>Approved connections</strong>, select <strong>+</strong>.</span></li>
        <li><span>Create a token, then paste it below with the server URL.</span></li>
      </ol>
      <form onSubmit={submit} className="setup-form">
        <label htmlFor="beeper-url">Beeper server URL</label>
        <input id="beeper-url" type="url" required value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="Address shown in Beeper Desktop" autoComplete="url" spellCheck={false} />
        <span className="field-hint">HTTP is suitable only for a trusted local or private network.</span>
        <label htmlFor="beeper-token">API token</label>
        <div className="secret-field">
          <input id="beeper-token" type={visible ? 'text' : 'password'} required value={token} onChange={e => setToken(e.target.value)} placeholder="Paste your approved-connection token" autoComplete="off" spellCheck={false} />
          <button type="button" className="secondary-button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide API token' : 'Show API token'}>{visible ? 'Hide' : 'Show'}</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions"><button className="primary-button wide" type="submit" disabled={pending}>{pending ? 'Testing connection…' : 'Test and connect'}</button></div>
      </form>
      <p className="setup-footnote">To send replies, voice notes, read receipts and archive changes, enable <strong>Allow sensitive actions</strong> for this token in Beeper.</p>
    </section>
  );
}
