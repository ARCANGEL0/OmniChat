// Settings live in the Even app's storage. A plain browser (dev, tests) falls back to localStorage.

import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { AIProviderId } from './ai/providers'
import type { SpeechProviderId } from './speech/providers'

// Key names are part of the stored data, so settings saved by earlier versions keep loading.
export interface AppConfig {
  route?: unknown
  /** The pairing code from OmniChat Bridge. Whoever holds it can read this user's chats. */
  pairingCode?: string
  apiBaseUrl?: string
  apiToken?: string
  speechApiBaseUrl?: string
  speechApiToken?: string
  speechApiModel?: string
  speechApiProvider?: SpeechProviderId
  speechApiLanguage?: string
  rewriteApiBaseUrl?: string
  rewriteApiToken?: string
  rewriteApiModel?: string
  rewriteApiProvider?: AIProviderId
  lastOpened?: { accountId: string | null; chatId: string | null; view: 'accounts' | 'chats' | 'messages' }
  disclaimerAcknowledged?: number
}

export interface SpeechApiConfig {
  baseUrl: string
  token: string
  model: string
  provider?: SpeechProviderId
  language?: string
}

export interface RewriteApiConfig {
  provider: AIProviderId
  baseUrl: string
  token: string
  model: string
}

const STORAGE_KEY = 'omnichat-config'

let even: EvenAppBridge | undefined

async function evenStorage(): Promise<EvenAppBridge | undefined> {
  if (even) return even
  try {
    even = await waitForEvenAppBridge()
  } catch {
    // Outside the Even app; try again next time rather than remembering the failure.
  }
  return even
}

function parse(text: string | null | undefined): AppConfig | undefined {
  if (!text) return undefined
  try {
    return JSON.parse(text) as AppConfig
  } catch {
    return undefined
  }
}

export async function getConfig(): Promise<AppConfig> {
  const bridge = await evenStorage()
  if (bridge) {
    try {
      const saved = parse(await bridge.getLocalStorage(STORAGE_KEY))
      if (saved) return saved
    } catch (error) {
      console.warn('[Config] Could not read Even storage', error)
    }
  }
  try {
    return parse(localStorage.getItem(STORAGE_KEY)) ?? {}
  } catch {
    return {}
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const text = JSON.stringify(config)
  const bridge = await evenStorage()
  if (bridge) {
    try {
      await bridge.setLocalStorage(STORAGE_KEY, text)
      return
    } catch (error) {
      console.warn('[Config] Could not write Even storage, using localStorage', error)
    }
  }
  localStorage.setItem(STORAGE_KEY, text)
}

let pendingWrites: Promise<unknown> = Promise.resolve()

/** Read, change and save one update at a time, so two quick updates can't undo each other. */
export function updateConfig(change: (config: AppConfig) => void | Promise<void>): Promise<void> {
  const write = pendingWrites.then(async () => {
    const config = await getConfig()
    await change(config)
    await saveConfig(config)
  })
  pendingWrites = write.catch(() => undefined)
  return write
}

export async function getApiConfig(): Promise<{ baseUrl: string; token: string } | null> {
  const { apiBaseUrl, apiToken } = await getConfig()
  return apiBaseUrl && apiToken ? { baseUrl: apiBaseUrl, token: apiToken } : null
}

export function updateApiConfig(baseUrl: string, token: string): Promise<void> {
  return updateConfig(config => {
    config.apiBaseUrl = baseUrl
    config.apiToken = token
  })
}

export function clearApiConfig(): Promise<void> {
  return updateConfig(config => {
    delete config.apiBaseUrl
    delete config.apiToken
  })
}

export async function getPairingCode(): Promise<string | null> {
  return (await getConfig()).pairingCode ?? null
}

export function savePairingCode(code: string): Promise<void> {
  return updateConfig(config => { config.pairingCode = code })
}

export function clearPairingCode(): Promise<void> {
  return updateConfig(config => { delete config.pairingCode })
}

export async function getSpeechApiConfig(): Promise<SpeechApiConfig | null> {
  const saved = await getConfig()
  if (!saved.speechApiBaseUrl) return null
  return {
    baseUrl: saved.speechApiBaseUrl,
    token: saved.speechApiToken ?? '',
    model: saved.speechApiModel ?? '',
    provider: saved.speechApiProvider || 'custom',
    language: saved.speechApiLanguage ?? '',
  }
}

export function updateSpeechApiConfig(baseUrl: string, token: string, model: string, provider: SpeechProviderId = 'custom', language = ''): Promise<void> {
  return updateConfig(config => {
    Object.assign(config, { speechApiBaseUrl: baseUrl, speechApiToken: token, speechApiModel: model, speechApiProvider: provider, speechApiLanguage: language })
  })
}

export async function getRewriteApiConfig(): Promise<RewriteApiConfig | null> {
  const saved = await getConfig()
  if (!saved.rewriteApiBaseUrl) return null
  return {
    provider: saved.rewriteApiProvider || 'custom',
    baseUrl: saved.rewriteApiBaseUrl,
    token: saved.rewriteApiToken ?? '',
    model: saved.rewriteApiModel ?? '',
  }
}

export function updateRewriteApiConfig(next: RewriteApiConfig): Promise<void> {
  return updateConfig(config => {
    Object.assign(config, { rewriteApiProvider: next.provider, rewriteApiBaseUrl: next.baseUrl, rewriteApiToken: next.token, rewriteApiModel: next.model })
  })
}

export function clearRewriteApiConfig(): Promise<void> {
  return updateConfig(config => {
    delete config.rewriteApiProvider
    delete config.rewriteApiBaseUrl
    delete config.rewriteApiToken
    delete config.rewriteApiModel
  })
}

export function clearLastOpenedState(): Promise<void> {
  return updateConfig(config => { delete config.lastOpened })
}

export async function getDisclaimerAcknowledgedCount(): Promise<number> {
  return (await getConfig()).disclaimerAcknowledged ?? 0
}

export function acknowledgeDisclaimer(): Promise<void> {
  return updateConfig(config => { config.disclaimerAcknowledged = (config.disclaimerAcknowledged ?? 0) + 1 })
}
