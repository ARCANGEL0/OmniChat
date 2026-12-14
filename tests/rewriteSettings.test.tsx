import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RewriteSettingsSection } from '../src/phone/components/RewriteSettingsSection';

describe('AI rewrite settings', () => {
  it('saves the selected provider, endpoint, key, and model', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onTest = vi.fn().mockResolvedValue(42);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={onTest} />);
    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'anthropic' } });
    fireEvent.change(screen.getByLabelText(/ai endpoint/i), { target: { value: 'https://ai.example/messages' } });
    fireEvent.change(screen.getByLabelText(/ai api key/i), { target: { value: 'secret' } });
    fireEvent.change(screen.getByLabelText(/ai model/i), { target: { value: 'claude-haiku-5-5' } });
    fireEvent.click(screen.getByRole('button', { name: /save ai rewrite/i }));
    expect(onSave).toHaveBeenCalledWith({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'secret', model: 'claude-haiku-5-5' });
    expect(await screen.findByText('AI rewrite saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /test ai connection/i }));
    expect(onTest).toHaveBeenCalledWith({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'secret', model: 'claude-haiku-5-5' });
    expect(await screen.findByText(/answered in 0.0s/i)).toBeInTheDocument();
  });

  it('allows a keyless Ollama configuration', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewriteSettingsSection config={null} onSave={onSave} onTest={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/ai provider/i), { target: { value: 'ollama' } });
    fireEvent.change(screen.getByLabelText(/ai endpoint/i), { target: { value: 'http://localhost:11434/v1/chat/completions' } });
    fireEvent.change(screen.getByLabelText(/ai model/i), { target: { value: 'llama3.1:8b' } });
    fireEvent.click(screen.getByRole('button', { name: /save ai rewrite/i }));
    expect(onSave).toHaveBeenCalledWith({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1/chat/completions', token: '', model: 'llama3.1:8b' });
  });
});
