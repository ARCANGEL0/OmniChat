export type SpeechProviderId = 'openai' | 'groq' | 'deepgram' | 'elevenlabs' | 'mistral' | 'together' | 'huggingface' | 'lemonfox' | 'assemblyai' | 'gladia' | 'speechmatics' | 'arcxapi' | 'custom';

export interface SpeechSettings {
  provider: SpeechProviderId;
  baseUrl: string;
  token: string;
  model: string;
  language: string;
  timeoutMs?: number;
}
export interface SpeechProviderPreset {
  id: SpeechProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
}

export const SPEECH_PROVIDERS: SpeechProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1/audio/transcriptions', defaultModel: 'gpt-4o-mini-transcribe' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1/audio/transcriptions', defaultModel: 'whisper-large-v3-turbo' },
  { id: 'deepgram', label: 'Deepgram', baseUrl: 'https://api.deepgram.com/v1/listen', defaultModel: 'nova-3' },
  { id: 'elevenlabs', label: 'ElevenLabs', baseUrl: 'https://api.elevenlabs.io/v1/speech-to-text', defaultModel: 'scribe_v1' },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1/audio/transcriptions', defaultModel: 'voxtral-mini-latest' },
  { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1/audio/transcriptions', defaultModel: 'openai/whisper-large-v3' },
  { id: 'huggingface', label: 'Hugging Face', baseUrl: 'https://router.huggingface.co/hf-inference/models', defaultModel: 'openai/whisper-large-v3-turbo' },
  { id: 'lemonfox', label: 'Lemonfox', baseUrl: 'https://api.lemonfox.ai/v1/audio/transcriptions', defaultModel: 'whisper-1' },
  { id: 'assemblyai', label: 'AssemblyAI', baseUrl: 'https://api.assemblyai.com', defaultModel: 'universal' },
  { id: 'gladia', label: 'Gladia', baseUrl: 'https://api.gladia.io', defaultModel: '' },
  { id: 'speechmatics', label: 'Speechmatics', baseUrl: 'https://asr.api.speechmatics.com/v2/jobs', defaultModel: 'enhanced' },
  { id: 'arcxapi', label: 'ArcxAPI', baseUrl: 'https://api.arcangelo.net/stt', defaultModel: 'g2-stt' },
  { id: 'custom', label: 'Custom OpenAI-compatible', baseUrl: '', defaultModel: '' },
];

export function providerPreset(id: SpeechProviderId): SpeechProviderPreset | undefined {
  return SPEECH_PROVIDERS.find(provider => provider.id === id);
}

export function modelFor(settings: SpeechSettings): string {
  return settings.model.trim() || providerPreset(settings.provider)?.defaultModel || '';
}
