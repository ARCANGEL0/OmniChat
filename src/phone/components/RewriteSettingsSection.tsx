import { useState, useEffect, useRef, type FormEvent } from 'react';
import { AI_PROVIDERS, type AIProviderId, type AISettings } from '../../services/ai';
import { listAIModels } from '../../services/ai/models';
import type { RewriteApiConfig } from '../../services';

interface RewriteSettingsSectionProps {
  config: RewriteApiConfig | null;
  onSave(config: RewriteApiConfig): Promise<void>;
  onTest(config: AISettings): Promise<number>;
}

export function RewriteSettingsSection({ config, onSave, onTest }: RewriteSettingsSectionProps) {
  const initialProvider = config?.provider ?? 'openai';
  const initialPreset = AI_PROVIDERS.find(provider => provider.id === initialProvider) ?? AI_PROVIDERS[0];
  const [provider, setProvider] = useState<AIProviderId>(initialProvider);
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl ?? initialPreset.baseUrl);
  const [token, setToken] = useState(config?.token ?? '');
  const [model, setModel] = useState(config?.model ?? '');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);

  // Model discovery state
  const [models, setModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const discoveryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);

  const isKeyless = provider === 'ollama';
  const canDiscover = isKeyless || token.trim().length > 0;

  // Debounced model discovery after key entry or provider/endpoint change
  useEffect(() => {
    if (!canDiscover || !baseUrl.trim()) {
      setModels([]);
      setModelsError('');
      return;
    }
    // Preserve saved model from config even before discovery finishes
    const savedModel = config?.model ?? '';
    if (savedModel && !models.includes(savedModel)) {
      setModels(prev => prev.includes(savedModel) ? prev : [savedModel, ...prev]);
    }
    setModelsLoading(true);
    setModelsError('');
    if (discoveryRef.current) clearTimeout(discoveryRef.current);
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    discoveryRef.current = setTimeout(async () => {
      try {
        const discovered = await listAIModels({ provider, baseUrl: baseUrl.trim(), token: token.trim(), model: '' });
        if (!controller.signal.aborted) {
          // Merge saved model into discovered list if not already present
          const merged = savedModel && !discovered.includes(savedModel)
            ? [savedModel, ...discovered]
            : discovered;
          setModels(merged);
          setModelsError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setModelsError(error instanceof Error ? error.message : 'Model discovery failed');
          // Keep saved model visible even on error
          setModels(savedModel ? [savedModel] : []);
        }
      } finally {
        if (!controller.signal.aborted) setModelsLoading(false);
      }
    }, 600);
    return () => {
      if (discoveryRef.current) clearTimeout(discoveryRef.current);
      controller.abort();
    };
  }, [provider, baseUrl, token, canDiscover]);

  function settings(): AISettings {
    return { provider, baseUrl: baseUrl.trim(), token: token.trim(), model: model.trim() };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setStatus('');
    try {
      await onSave(settings());
      setStatus(baseUrl.trim() ? 'AI rewrite saved.' : 'AI rewrite disabled.');
    } catch {
      setStatus('AI settings could not be saved.');
    } finally { setPending(false); }
  }

  return (
    <section className="rewrite-settings" aria-labelledby="rewrite-settings-title">
      <header><span className="step-label">Optional</span><h2 id="rewrite-settings-title">AI rewrite</h2><p className="muted">Fix transcription mistakes using the last three chat messages for context. No answer is generated and your original wording is preserved where possible.</p></header>
      <form className="setup-form" onSubmit={save}>
        <label htmlFor="ai-provider">AI provider</label>
        <select id="ai-provider" value={provider} onChange={event => {
          const next = event.target.value as AIProviderId;
          const preset = AI_PROVIDERS.find(item => item.id === next)!;
          setProvider(next);
          setBaseUrl(preset.baseUrl);
          setModel('');
          setModels([]);
          setStatus('');
        }}>
          {AI_PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <label htmlFor="ai-endpoint">AI endpoint</label>
        <input id="ai-endpoint" type={baseUrl ? 'url' : 'text'} required={provider === 'coarena' || provider === 'custom'} value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://your-endpoint.example/v1/chat/completions" spellCheck={false} />
        <span className="field-hint">Leave blank to disable rewrite. Coarena and custom endpoints are required when selected.</span>
        <label htmlFor="ai-token">AI API key (if required)</label>
        <input id="ai-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" spellCheck={false} />
        <label htmlFor="ai-model">AI model</label>
        <select id="ai-model" className="model-select" value={model} onChange={event => setModel(event.target.value)} disabled={modelsLoading || (!canDiscover && models.length === 0)}>
          <option value="">{modelsLoading ? 'Discovering models…' : models.length ? 'Select a model' : canDiscover ? 'No models discovered' : 'Enter API key to discover models'}</option>
          {models.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        {modelsError && <p className="model-note" role="alert">{modelsError}</p>}
        {!modelsLoading && canDiscover && models.length > 0 && <p className="model-note">{models.length} model{models.length !== 1 ? 's' : ''} available</p>}
        {status && <p role="status" className="settings-status">{status}</p>}
        <div className="stt-actions">
          <button className="secondary-button" type="button" disabled={pending} onClick={async () => {
            setPending(true); setStatus('Testing AI connection…');
            try { const ms = await onTest(settings()); setStatus(`AI answered in ${(ms / 1000).toFixed(1)}s.`); }
            catch (error) { setStatus(error instanceof Error ? error.message : 'AI connection test failed.'); }
            finally { setPending(false); }
          }}>Test AI connection</button>
          <button className="primary-button" type="submit" disabled={pending || !model.trim()}>Save AI rewrite</button>
        </div>
      </form>
    </section>
  );
}
