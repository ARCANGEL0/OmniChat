# Beeper and network compatibility

## Verified API contracts

- `GET /v1/accounts` supplies `network`, `bridge.type`, `status`, optional `capabilities`, and identity fields on current Beeper Desktop. OmniChat keeps each `accountID` separate and uses generic metadata fallbacks for older servers.
- `GET /v1/chats?accountIDs=...` provides account-scoped pagination.
- `POST /v1/chats/{chatID}/archive` accepts `{ "archived": true }` and `{ "archived": false }` for archive and unarchive. OmniChat awaits confirmation and rolls back failed local transitions.
- Text sends use `POST /v1/chats/{chatID}/messages`; voice notes use `/v1/assets/upload/base64` followed by an attachment with `type: "voice-note"` and OGG/Opus metadata.

Official reference: https://developers.beeper.com/desktop-api and the linked resource-specific pages.

## Arbitrary user configuration

No personal endpoint, account ID, token, provider key, or account-specific URL is hardcoded; the Beeper token lives in OmniChat Bridge on the user's computer. Duplicate protocols remain distinct account destinations.

Every outbound request needs both Even Hub network permission and normal browser CORS. LAN/private HTTP may also be subject to platform cleartext or mixed-content restrictions; HTTPS is recommended outside a trusted private network.

## Network whitelist

Since 0.5.0 `app.json` lists exact origins only: the OmniChat relay (`https://` and `wss://`) and the preset speech and AI providers. Beeper Desktop is reached through the relay and the user's Bridge, so it needs no whitelist entry; custom endpoints go through the Bridge too.

## Speech providers

Request shapes are covered by synthetic tests for the OpenAI-compatible adapter, ArcxAPI, Deepgram, AssemblyAI, and error redaction/timeouts. The catalog also includes Groq, ElevenLabs, Mistral, Together AI, Hugging Face, Lemonfox, Gladia, and Speechmatics using the previously established integration patterns.

Live provider calls require each user's own credentials and were not performed as part of synthetic verification. Provider-specific CORS, model availability, quotas, and network support must be checked with the Test connection action before release.

## Sensitive-action testing

No real conversation is used for automated archive, send, or voice-note mutation tests. Those checks require a user-designated safe test chat and are separate from simulator validation.
