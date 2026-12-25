import { useState, type FormEvent } from 'react';
import { OmniChatBrand } from '../components/OmniChatBrand';

interface SetupScreenProps {
  initialError?: string;
  initialConfig?: { baseUrl: string; token: string } | null;
  onConnect(baseUrl: string, token: string): Promise<unknown>;
}

export function SetupScreen({ initialError = '', initialConfig, onConnect }: SetupScreenProps) {
  const [baseUrl, setBaseUrl] = useState(initialConfig?.baseUrl ?? '');
  const [token, setToken] = useState(initialConfig?.token ?? '');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(initialError);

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
    <main className="setup-shell">
      <section className="setup-intro" aria-labelledby="omnichat-title">
        <OmniChatBrand />
        <h1 id="omnichat-title">Every network, in its own place.</h1>
        <p>Connect Beeper Desktop to read and reply from your phone and Even G2. Your server, your accounts, your keys.</p>
      </section>
      <section className="setup-panel" aria-labelledby="connect-title">
        <h2 id="connect-title">Connect to Beeper Desktop</h2>
        <ol className="setup-steps">
          <li><span>Open <strong>Settings → Integrations</strong> and turn on <strong>Allow connections</strong>.<img src="/beeper-desktop-setup/01-integrations.png" alt="" loading="lazy" /></span></li>
          <li><span>Under <strong>Approved connections</strong>, select <strong>+</strong>.<img src="/beeper-desktop-setup/02-approved-connections.png" alt="" loading="lazy" /></span></li>
          <li><span>Create a token, then paste it below with the server URL.<img src="/beeper-desktop-setup/03-create-access-token.png" alt="" loading="lazy" /></span></li>
        </ol>
        <form onSubmit={submit} className="setup-form">
          <label htmlFor="beeper-url">Beeper server URL</label>
          <input id="beeper-url" type="url" required value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://your-server.example" autoComplete="url" spellCheck={false} />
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
    </main>
  );
}
