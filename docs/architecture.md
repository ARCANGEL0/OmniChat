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

## Optional relay

`relay/worker.js` is a separate, user-deployed Cloudflare Worker. Exact upstream origins and Bearer authentication are required. It is not part of the production web bundle and there is no OmniChat-operated backend.
