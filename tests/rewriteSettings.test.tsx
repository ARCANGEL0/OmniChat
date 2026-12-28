import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { RewriteSettingsSection } from '../src/phone/components/RewriteSettingsSection';

// Mock model discovery so tests don't hit real endpoints
vi.mock('../src/services/ai/models', () => ({
  listAIModels: vi.fn(),
  modelsUrlFor: vi.fn(() => 'https://mock/models'),
}));

import { listAIModels } from '../src/services/ai/models';

const mockModels = listAIModels as ReturnType<typeof vi.fn>;

beforeEach(() => {
  mockModels.mockReset();
});

describe('AI rewrite settings', () => {
  it('discovers models after entering API key and saves selection', async () => {
    mockModels.mockResolvedValue(['claude-haiku-5-5', 'claude-sonnet-4-20250514']);
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onTest = vi.fn().mockResolvedValue(42);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={onTest} />);

    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'anthropic' } });
    fireEvent.change(screen.getByLabelText(/ai endpoint/i), { target: { value: 'https://ai.example/messages' } });
    fireEvent.change(screen.getByLabelText(/ai api key/i), { target: { value: 'secret' } });

    await waitFor(() => expect(mockModels).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => {
      const select = screen.getByLabelText(/ai model/i, { selector: 'select' }) as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    }, { timeout: 3000 });

    fireEvent.change(screen.getByLabelText(/ai model/i, { selector: 'select' }), { target: { value: 'claude-haiku-5-5' } });
    fireEvent.click(screen.getByRole('button', { name: /save ai rewrite/i }));
    expect(onSave).toHaveBeenCalledWith({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'secret', model: 'claude-haiku-5-5' });
    expect(await screen.findByText('AI rewrite saved.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /test ai connection/i }));
    expect(onTest).toHaveBeenCalledWith({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'secret', model: 'claude-haiku-5-5' });
    expect(await screen.findByText(/answered in 0.0s/i)).toBeInTheDocument();
  });

  it('discovers Ollama models without API key', async () => {
    mockModels.mockResolvedValue(['llama3.1:8b', 'mistral:7b']);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'ollama' } });

    await waitFor(() => expect(mockModels).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => {
      const select = screen.getByLabelText(/ai model/i, { selector: 'select' }) as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    }, { timeout: 3000 });

    fireEvent.change(screen.getByLabelText(/ai model/i, { selector: 'select' }), { target: { value: 'llama3.1:8b' } });
    fireEvent.click(screen.getByRole('button', { name: /save ai rewrite/i }));
    expect(onSave).toHaveBeenCalledWith({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1/chat/completions', token: '', model: 'llama3.1:8b' });
  });

  it('preserves saved model in dropdown even before discovery', async () => {
    mockModels.mockResolvedValue(['gpt-4o', 'gpt-4o-mini']);
    const config = { provider: 'openai' as const, baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'saved-key', model: 'gpt-4o-mini' };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewriteSettingsSection config={config} onSave={onSave} onTest={vi.fn()} />);

    const select = screen.getByLabelText(/ai model/i, { selector: 'select' }) as HTMLSelectElement;
    expect(select.value).toBe('gpt-4o-mini');

    await waitFor(() => expect(mockModels).toHaveBeenCalled(), { timeout: 3000 });
  });

  it('resets model when provider changes', async () => {
    mockModels.mockResolvedValue(['model-a']);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/ai api key/i), { target: { value: 'key' } });
    await waitFor(() => expect(mockModels).toHaveBeenCalled(), { timeout: 3000 });

    fireEvent.change(screen.getByLabelText(/ai model/i, { selector: 'select' }), { target: { value: 'model-a' } });
    expect((screen.getByLabelText(/ai model/i, { selector: 'select' }) as HTMLSelectElement).value).toBe('model-a');

    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'deepseek' } });
    expect((screen.getByLabelText(/ai model/i, { selector: 'select' }) as HTMLSelectElement).value).toBe('');
  });

  it('allows typing a custom model name manually when no models are discovered', async () => {
    mockModels.mockResolvedValue([]);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'deepseek' } });
    fireEvent.change(screen.getByLabelText(/ai api key/i), { target: { value: 'key' } });

    await waitFor(() => expect(mockModels).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => expect(screen.getByText('No models discovered')).toBeInTheDocument(), { timeout: 3000 });

    const input = screen.getByPlaceholderText(/or type a model name manually/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'deepseek-reasoner' } });
    fireEvent.click(screen.getByRole('button', { name: /save ai rewrite/i }));
    expect(onSave).toHaveBeenCalledWith({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1/chat/completions', token: 'key', model: 'deepseek-reasoner' });
  });

  it('warns that a tested but unsaved model is not what the glasses use', async () => {
    mockModels.mockResolvedValue(['openrouter/free', 'z-ai/glm-5.3:free']);
    const config = { provider: 'openrouter' as const, baseUrl: 'https://openrouter.ai/api/v1/chat/completions', token: 'saved-key', model: 'openai/gpt-4o-mini' };
    const onTest = vi.fn().mockResolvedValue(1200);
    render(<RewriteSettingsSection config={config} onSave={vi.fn().mockResolvedValue(undefined)} onTest={onTest} />);

    fireEvent.change(screen.getByPlaceholderText(/or type a model name manually/i), { target: { value: 'openrouter/free' } });
    fireEvent.click(screen.getByRole('button', { name: /test ai connection/i }));
    expect(await screen.findByText(/answered in 1.2s.*save to use these settings on the glasses/i)).toBeInTheDocument();
  });

  it('does not warn when the tested settings are the saved ones', async () => {
    mockModels.mockResolvedValue(['openrouter/free']);
    const config = { provider: 'openrouter' as const, baseUrl: 'https://openrouter.ai/api/v1/chat/completions', token: 'saved-key', model: 'openrouter/free' };
    render(<RewriteSettingsSection config={config} onSave={vi.fn().mockResolvedValue(undefined)} onTest={vi.fn().mockResolvedValue(1200)} />);

    fireEvent.click(screen.getByRole('button', { name: /test ai connection/i }));
    expect(await screen.findByText('AI answered in 1.2s.')).toBeInTheDocument();
  });
});
