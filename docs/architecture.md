# Architecture

## Runtime

OmniChat is a React/TypeScript web app inside the Even companion app's WebView. Phone and glasses presenters share one account-scoped store. The glasses are a 576×288 container render target; application logic and network calls remain on the phone.

## State and isolation

`src/state/appStore.ts` is canonical. `accountID` is the data-isolation boundary, never a network name. Chats are cached by `(accountID, archived)`, messages by `(accountID, chatID)`, and requests carry per-scope generations so stale responses cannot overwrite newer state.

Routes are `networks → chats(active|archived) → conversation`. Restored routes are validated against current accounts. Two accounts using the same protocol remain separate destinations.

## Services

- `beeperClient.ts`: Beeper transport, account-scoped pagination, redacted errors, timeouts, archive/unarchive, messages, reactions, uploads, and realtime events.
- `services/audio/VoiceSessionController.ts`: bounded recording state machine, PCM buffer, waveform ticks, transcription review, explicit sends, and hardware cleanup.
- `services/speech/`: provider presets, OpenAI-compatible and provider-specific adapters, queued polling, and safe errors.
- `services/config.ts`: Even bridge persistence with browser fallback for development. No unpublished background-state APIs.

## Glasses

`src/glasses/pages/` builds network, chat, conversation, and voice pages. `pageContract.ts` and `layout.ts` enforce canvas, ID/name, z-order, event-capture, and container limits. `renderQueue.ts` serializes native work and drops stale renders. `pageRenderer.ts` creates once and rebuilds after remounts.

Recording updates only the composer text container. Recorded/review states use focused pages. Menus are replaced on rebuild and always include the actions appropriate to the current route.

## Phone

`src/phone/` contains setup, network, chat, conversation, and speech settings screens. Manrope is bundled through Fontsource. CSS uses cool-neutral surfaces, one cobalt accent, responsive network navigation, and directional bubbles. All message text is React-rendered without `dangerouslySetInnerHTML`; attachment URLs are protocol-filtered.

## Relay and Bridge

`src/relay/` is the shared protocol: pairing codes, HKDF room keys, the XChaCha20-Poly1305 session with handshake and sequence numbers, the message format and the relay wire format. `relay/` is a small Bun server, one room per paired computer, that forwards sealed frames between the Bridge and phones over WebSockets. `bridge/` is the Python desktop program (`server.py` and `omnichat_bridge/`) that holds the Beeper token and answers the phone's requests from Beeper Desktop or Beeper Server; on its first run it installs its pinned libraries into `.omnichat-env/` next to itself. `bridge/tests/vectors.json`, written by `scripts/relay-vectors.ts`, keeps its encryption byte-compatible with `src/relay/`.

In the app, `BeeperClient` and the media loaders use a `BeeperTransport` (`src/services/beeperTransport.ts`): `RelayConnection` in store builds, `createDemoTransport` for the demo, or direct HTTP in private builds. `netFetch` sends custom speech and AI endpoints through the Bridge.
