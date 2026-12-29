export type AIProviderId = 'openai' | 'anthropic' | 'nvidia' | 'ollama' | 'openrouter' | 'coarena' | 'glm' | 'venice' | 'deepseek' | 'custom';

export interface AISettings {
  provider: AIProviderId;
  baseUrl: string;
  token: string;
  model: string;
  timeoutMs?: number;
}

export interface AIProviderPreset {
  id: AIProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
}

export const AI_PROVIDERS: AIProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1/chat/completions', defaultModel: 'gpt-4o-mini' },
  { id: 'anthropic', label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1/messages', defaultModel: 'claude-haiku-5-5' },
  { id: 'nvidia', label: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1/chat/completions', defaultModel: 'nvidia/llama-3.1-nemotron-70b-instruct' },
  // Ollama runs on the user's computer, so the Bridge makes this call (and adds http://, since the address has no scheme).
  { id: 'ollama', label: 'Ollama', baseUrl: 'localhost:11434/v1/chat/completions', defaultModel: 'llama3.1:8b' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1/chat/completions', defaultModel: 'openai/gpt-4o-mini' },
  { id: 'coarena', label: 'Coarena', baseUrl: '', defaultModel: '' },
  { id: 'glm', label: 'GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', defaultModel: 'glm-4-flash' },
  { id: 'venice', label: 'Venice', baseUrl: 'https://api.venice.ai/api/v1/chat/completions', defaultModel: 'llama-3.3-70b' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1/chat/completions', defaultModel: 'deepseek-chat' },
  { id: 'custom', label: 'Custom OpenAI-compatible', baseUrl: '', defaultModel: '' },
];

export function providerPreset(id: AIProviderId): AIProviderPreset | undefined {
  return AI_PROVIDERS.find(provider => provider.id === id);
}

export function modelFor(settings: AISettings): string {
  const model = settings.model.trim();
  if (!model) throw new Error('AI model is required');
  return model;
}
