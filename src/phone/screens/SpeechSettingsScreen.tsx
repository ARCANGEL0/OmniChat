import { useState, type FormEvent } from 'react';
import type { SpeechApiConfig } from '../../services';
import { RewriteSettingsSection } from '../components/RewriteSettingsSection';
import type { RewriteApiConfig } from '../../services';
import type { AISettings } from '../../services/ai';
import { SPEECH_PROVIDERS, testProvider, type SpeechProviderId, type SpeechSettings } from '../../services/speech';
import { connectionStatus, type Connection } from '../connectionStatus';

interface SpeechSettingsScreenProps {
  config: SpeechApiConfig | null;
  onSave(baseUrl: string, token: string, model: string, provider: SpeechProviderId, language: string): Promise<void>;
  rewriteConfig?: RewriteApiConfig | null;
  onSaveRewrite?(config: RewriteApiConfig): Promise<void>;
  onTestRewrite?(config: AISettings): Promise<number>;
  apiConfig?: { baseUrl: string; token: string } | null;
  connection?: Connection;
  onLogout?(): void;
  version?: string;
}

/** Settings: connection, speech to text, AI rewrite and about, as grouped cards. */
export function SpeechSettingsScreen({ config, onSave, rewriteConfig = null, onSaveRewrite, onTestRewrite, apiConfig, connection = { mode: 'direct' }, onLogout, version }: SpeechSettingsScreenProps) {
  const initialProvider = config?.provider ?? 'openai';
  const initialPreset = SPEECH_PROVIDERS.find(provider => provider.id === initialProvider) ?? SPEECH_PROVIDERS[0];
  const [provider, setProvider] = useState<SpeechProviderId>(initialProvider);
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl ?? initialPreset.baseUrl);
  const [token, setToken] = useState(config?.token ?? '');
  const [model, setModel] = useState(config?.model ?? initialPreset.defaultModel);
  const [language, setLanguage] = useState(config?.language ?? '');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);

  const settings = (): SpeechSettings => ({ provider, baseUrl: baseUrl.trim(), token: token.trim(), model: model.trim(), language: language.trim().toLowerCase() });

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setStatus('');
    try {
      const next = settings();
      await onSave(next.baseUrl, next.token, next.model, next.provider, next.language);
      setStatus('Speech settings saved.');
    } catch {
      setStatus('Settings could not be saved. Check the values and try again.');
    } finally { setPending(false); }
  }

  return (
    <main className="screen">
      <header className="screen-header"><h1>Settings</h1></header>
      {apiConfig && <ConnectionCard apiConfig={apiConfig} connection={connection} onLogout={onLogout} />}
      <section className="settings-group" aria-labelledby="speech-title">
      <header><h2 id="speech-title">Speech to text</h2><p>Choose who transcribes your recordings. Your audio goes only to the provider or custom endpoint you select.</p></header>
      <form className="setup-form" onSubmit={save}>
        <label htmlFor="speech-provider">Provider</label>
        <select id="speech-provider" value={provider} onChange={event => {
          const next = event.target.value as SpeechProviderId;
          const preset = SPEECH_PROVIDERS.find(item => item.id === next)!;
          setProvider(next);
          setBaseUrl(preset.baseUrl);
          setModel(preset.defaultModel);
          setStatus('');
        }}>
          {SPEECH_PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <label htmlFor="speech-url">{provider === 'custom' ? 'Full transcription endpoint' : 'Provider endpoint'}</label>
        <input id="speech-url" type="url" required={provider === 'custom'} value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://your-endpoint.example/v1/audio/transcriptions" spellCheck={false} />
        <span className="field-hint">Custom endpoints use multipart OpenAI-compatible <code>/audio/transcriptions</code> requests.</span>
        <label htmlFor="speech-token">API key (if required)</label>
        <input id="speech-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" spellCheck={false} />
        <label htmlFor="speech-model">Model</label>
        <input id="speech-model" value={model} onChange={event => setModel(event.target.value)} placeholder="Provider default" spellCheck={false} />
        <label htmlFor="speech-language">Language (optional)</label>
        <input id="speech-language" value={language} onChange={event => setLanguage(event.target.value)} placeholder="Auto detect, or en, de, pt…" maxLength={8} spellCheck={false} />
        {status && <p role="status" className="settings-status">{status}</p>}
        <div className="stt-actions">
          <button className="secondary-button" type="button" disabled={pending} onClick={async () => {
            setPending(true); setStatus('Testing with one second of silence…');
            try { const ms = await testProvider(settings()); setStatus(`Connection answered in ${(ms / 1000).toFixed(1)}s.`); }
            catch (error) { setStatus(error instanceof Error ? error.message : 'Connection test failed.'); }
            finally { setPending(false); }
          }}>Test connection</button>
          <button className="primary-button" type="submit" disabled={pending}>Save speech settings</button>
        </div>
      </form>
      </section>
      {onSaveRewrite && onTestRewrite && <RewriteSettingsSection config={rewriteConfig} onSave={onSaveRewrite} onTest={onTestRewrite} />}
      <section className="settings-group" aria-labelledby="about-title">
        <header><h2 id="about-title">About</h2></header>
        <dl className="about-list">
          <dt>Version</dt><dd>{version ?? '—'}</dd>
          <dt>Licences</dt><dd>MIT, with third-party notices in the app bundle</dd>
        </dl>
      </section>
    </main>
  );
}

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

function ConnectionCard({ apiConfig, connection, onLogout }: { apiConfig: { baseUrl: string }; connection: Connection; onLogout?(): void }) {
  const status = connectionStatus(connection);
  const copy = {
    relay: { about: 'Paired with OmniChat Bridge on your computer. Messages are encrypted between your phone and your computer.', action: 'Unpair this phone' },
    demo: { about: 'You’re trying OmniChat with sample chats. Nothing is sent anywhere.', action: 'Leave the demo' },
    direct: { about: 'The Beeper Desktop server this phone talks to.', action: 'Disconnect' },
    none: { about: 'The Beeper Desktop server this phone talks to.', action: 'Disconnect' },
  }[connection.mode];
  return (
    <section className="settings-group" aria-labelledby="connection-title">
      <header><h2 id="connection-title">Connection</h2><p>{copy.about}</p></header>
      <div className="connection-row">
        <span className={`status-dot${status.tone === 'connected' ? '' : ` ${status.tone}`}`} aria-hidden="true" />
        {connection.mode === 'direct' || connection.mode === 'none' ? <code>{hostOf(apiConfig.baseUrl)}</code> : <span>{status.label}</span>}
      </div>
      {onLogout && <div className="form-actions"><button type="button" className={connection.mode === 'demo' ? 'secondary-button' : 'danger-button'} onClick={onLogout}>{copy.action}</button></div>}
    </section>
  );
}
