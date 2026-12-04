import { useState, type FormEvent } from 'react';
import type { SpeechApiConfig } from '../../services';

interface SpeechSettingsScreenProps {
  config: SpeechApiConfig | null;
  onSave(baseUrl: string, token: string, model: string): Promise<void>;
  onClose(): void;
}

export function SpeechSettingsScreen({ config, onSave, onClose }: SpeechSettingsScreenProps) {
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl ?? '');
  const [token, setToken] = useState(config?.token ?? '');
  const [model, setModel] = useState(config?.model ?? '');
  const [error, setError] = useState('');
  return (
    <main className="settings-shell">
      <button type="button" className="back-button" onClick={onClose}>← Back</button>
      <header><span className="step-label">Voice</span><h1>Speech to text</h1><p>Configure your own OpenAI-compatible transcription endpoint. Provider presets arrive with the voice workflow.</p></header>
      <form className="setup-form" onSubmit={async (event: FormEvent) => {
        event.preventDefault(); setError('');
        try { await onSave(baseUrl.trim(), token.trim(), model.trim()); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Settings could not be saved'); }
      }}>
        <label htmlFor="speech-url">Transcription endpoint</label>
        <input id="speech-url" type="url" required value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://provider.example/v1" />
        <label htmlFor="speech-token">Provider API key</label>
        <input id="speech-token" type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" />
        <label htmlFor="speech-model">Model</label>
        <input id="speech-model" value={model} onChange={e => setModel(e.target.value)} placeholder="Provider default" />
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="primary-button" type="submit">Save speech settings</button>
      </form>
    </main>
  );
}
