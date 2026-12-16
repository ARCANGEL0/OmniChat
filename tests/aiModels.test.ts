import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { listAIModels, modelsUrlFor } from '../src/services/ai/models';
import type { AISettings } from '../src/services/ai/providers';

describe('modelsUrlFor', () => {
  it('derives /models from OpenAI completions endpoint', () => {
    expect(modelsUrlFor({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'k', model: '' }))
      .toBe('https://api.openai.com/v1/models');
  });

  it('derives /models from Anthropic messages endpoint', () => {
    expect(modelsUrlFor({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1/messages', token: 'k', model: '' }))
      .toBe('https://api.anthropic.com/v1/models');
  });

  it('derives /models from Ollama completions endpoint', () => {
    expect(modelsUrlFor({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1/chat/completions', token: '', model: '' }))
      .toBe('http://localhost:11434/v1/models');
  });

  it('appends /models to custom endpoint', () => {
    expect(modelsUrlFor({ provider: 'custom', baseUrl: 'https://my-host.example/v1/chat/completions', token: 'k', model: '' }))
      .toBe('https://my-host.example/v1/models');
  });

  it('throws for blank endpoint', () => {
    expect(() => modelsUrlFor({ provider: 'custom', baseUrl: '', token: '', model: '' })).toThrow('endpoint');
  });
});

describe('listAIModels', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('parses OpenAI {data:[{id}]} format', async () => {
    (fetch as any).mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }] }), { status: 200 }));
    const models = await listAIModels({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'sk-test', model: '' });
    expect(models).toEqual(['gpt-4o', 'gpt-4o-mini']);
    const call = (fetch as any).mock.calls[0];
    expect(call[0]).toBe('https://api.openai.com/v1/models');
    expect(call[1].headers.Authorization).toBe('Bearer sk-test');
  });

  it('parses Ollama {models:[{name}]} format', async () => {
    (fetch as any).mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'llama3.1:8b' }, { name: 'mistral:7b' }] }), { status: 200 }));
    const models = await listAIModels({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1/chat/completions', token: '', model: '' });
    expect(models).toEqual(['llama3.1:8b', 'mistral:7b']);
    const call = (fetch as any).mock.calls[0];
    expect(call[1].headers.Authorization).toBeUndefined();
  });

  it('parses Anthropic {data:[{id}]} format with x-api-key', async () => {
    (fetch as any).mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'claude-sonnet-4-20250514' }] }), { status: 200 }));
    const models = await listAIModels({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1/messages', token: 'sk-ant-test', model: '' });
    expect(models).toEqual(['claude-sonnet-4-20250514']);
    const call = (fetch as any).mock.calls[0];
    expect(call[1].headers['x-api-key']).toBe('sk-ant-test');
    expect(call[1].headers['anthropic-version']).toBe('2023-06-01');
  });

  it('parses bare array format', async () => {
    (fetch as any).mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'model-a' }, { id: 'model-b' }]), { status: 200 }));
    const models = await listAIModels({ provider: 'custom', baseUrl: 'https://my-host.example/v1/chat/completions', token: 'k', model: '' });
    expect(models).toEqual(['model-a', 'model-b']);
  });

  it('returns empty array when no models found', async () => {
    (fetch as any).mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const models = await listAIModels({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'k', model: '' });
    expect(models).toEqual([]);
  });

  it('throws sanitized error on HTTP failure', async () => {
    (fetch as any).mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
    await expect(listAIModels({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'bad-key', model: '' }))
      .rejects.toThrow('401');
  });

  it('throws on network error without leaking endpoint', async () => {
    (fetch as any).mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(listAIModels({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions', token: 'k', model: '' }))
      .rejects.toThrow('Could not reach');
  });
});
