import { useState, type FormEvent } from 'react';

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
        <div className="brand-mark" aria-hidden="true"><span>O</span></div>
        <p className="brand-name">OmniChat</p>
        <h1 id="omnichat-title">Every conversation,<br />in its own place.</h1>
        <p>Connect your Beeper Desktop and choose exactly which network you want to focus on.</p>
        <div className="setup-principles" aria-label="Privacy principles">
          <span>Your server</span><span>Your accounts</span><span>Your keys</span>
        </div>
      </section>
      <section className="setup-panel" aria-labelledby="connect-title">
        <div className="step-label">Connection setup</div>
        <h2 id="connect-title">Connect to Beeper</h2>
        <p className="muted">Use the Desktop API details from Beeper → Settings → Integrations. Nothing is preconfigured.</p>
        <form onSubmit={submit} className="setup-form">
          <label htmlFor="beeper-url">Beeper server URL</label>
          <input id="beeper-url" type="url" required value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://your-server.example" autoComplete="url" spellCheck={false} />
          <span className="field-hint">HTTP is suitable only for a trusted local or private network.</span>
          <label htmlFor="beeper-token">API token</label>
          <div className="secret-field">
            <input id="beeper-token" type={visible ? 'text' : 'password'} required value={token} onChange={e => setToken(e.target.value)} placeholder="Paste your approved-connection token" autoComplete="off" spellCheck={false} />
            <button type="button" className="quiet-button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide API token' : 'Show API token'}>{visible ? 'Hide' : 'Show'}</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={pending}>{pending ? 'Testing connection…' : 'Test and connect'}</button>
        </form>
        <p className="setup-footnote">For replies and archive actions, enable <strong>Allow sensitive actions</strong> for this token in Beeper.</p>
      </section>
    </main>
  );
}
