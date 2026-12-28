import { useRef, useState, type FormEvent } from 'react';
import { OmniChatBrand } from '../components/OmniChatBrand';
import { RELAY_ORIGIN } from '../../relay/origin';
import { scanPairingCode } from '../scanPairingCode';

interface DirectConnect {
  initialConfig?: { baseUrl: string; token: string } | null;
  onConnect(baseUrl: string, token: string): Promise<unknown>;
}

interface SetupScreenProps {
  initialError?: string;
  onPair(code: string): Promise<void>;
  onDemo(): Promise<void>;
  onScan?(): Promise<string | undefined>;
  /** Private builds only: connect straight to a Beeper server URL. */
  direct?: DirectConnect;
}

/** Links open in an in-app browser on the Even app, so the download address is plain text to copy. */
const DOWNLOAD_ADDRESS = `${RELAY_ORIGIN.replace(/^https:\/\//, '')}/get`;

export function SetupScreen({ initialError = '', onPair, onDemo, onScan = scanPairingCode, direct }: SetupScreenProps) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<'scan' | 'pair' | 'demo' | null>(null);
  const [error, setError] = useState(direct?.initialConfig ? '' : initialError);
  const [copied, setCopied] = useState(false);
  const [showDirect, setShowDirect] = useState(Boolean(direct?.initialConfig));
  const addressRef = useRef<HTMLTextAreaElement>(null);

  async function run(kind: 'scan' | 'pair' | 'demo', action: () => Promise<void>) {
    setPending(kind);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Pairing failed. Try again.');
    } finally {
      setPending(null);
    }
  }

  const scan = () => run('scan', async () => {
    const scanned = await onScan();
    if (!scanned) throw new Error('No pairing code found. Hold the phone steady with the whole code in view, or type it below.');
    await onPair(scanned);
  });

  const pairTyped = (event: FormEvent) => {
    event.preventDefault();
    void run('pair', () => onPair(code));
  };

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
            <span>Download <strong>OmniChat Bridge</strong> on that computer and open it.
              <textarea ref={addressRef} className="setup-address" readOnly rows={1} value={DOWNLOAD_ADDRESS} aria-label="Download address" onFocus={event => event.target.select()} />
              <button type="button" className="quiet-button" onClick={copyAddress}>{copied ? 'Copied' : 'Copy address'}</button>
            </span>
          </li>
          <li><span>Sign in to Beeper on the page the Bridge opens, then scan the pairing code it shows.</span></li>
        </ol>
        <div className="form-actions">
          <button type="button" className="primary-button wide" onClick={() => void scan()} disabled={pending !== null}>{pending === 'scan' ? 'Reading the code…' : 'Scan pairing code'}</button>
        </div>
        <form className="setup-form" onSubmit={pairTyped}>
          <label htmlFor="pairing-code">Or type the code shown under it</label>
          <input id="pairing-code" value={code} onChange={event => setCode(event.target.value)} placeholder="ABCD EFGH IJKL …" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="secondary-button" disabled={!code.trim() || pending !== null}>{pending === 'pair' ? 'Pairing…' : 'Pair'}</button>
          </div>
        </form>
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
        <li><span>Open <strong>Settings → Integrations</strong> and turn on <strong>Allow connections</strong>.<img src="/beeper-desktop-setup/01-integrations.png" alt="" loading="lazy" /></span></li>
        <li><span>Under <strong>Approved connections</strong>, select <strong>+</strong>.<img src="/beeper-desktop-setup/02-approved-connections.png" alt="" loading="lazy" /></span></li>
        <li><span>Create a token, then paste it below with the server URL.<img src="/beeper-desktop-setup/03-create-access-token.png" alt="" loading="lazy" /></span></li>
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
