# Privacy

OmniChat is a client for each user's own Beeper Desktop. The only server OmniChat runs is the relay that connects the phone to the user's computer, and it can't read what passes through it. It runs on our own server; Cloudflare carries the traffic to it through a tunnel and sees IP addresses, as for any website it serves.

## Data paths

- Beeper chats and messages travel between OmniChat on the phone and OmniChat Bridge on the user's computer through the OmniChat relay, sealed with XChaCha20-Poly1305 under keys derived from the pairing code. The relay sees a room id, frame sizes and timing. It stores only a hash of the room id, a hash of the room's token and the day the room was last used, plus total traffic per day, and never writes down IP addresses. Rooms unused for 90 days are deleted.
- The pairing code never passes through the relay: the phone reads it from the Bridge's screen. The Beeper access token stays on the computer.
- Custom speech or AI endpoints, including a local Ollama, are called by the Bridge on the computer. Preset providers are called by the phone directly.
- Private builds with direct mode talk to the configured Beeper Desktop URL instead.
- Voice notes are uploaded to the selected Beeper chat only after an explicit **Send audio** action.
- **Transcribe** sends the current recording to the selected STT provider. Text is sent only after **Send text**.
- The provider connection test sends one second of silence, not a personal recording.
- Route and provider settings persist through the Even bridge where available. No encryption guarantee is implied for local storage.

## Repository hygiene

Fixtures use fictional identities and example domains. Real access tokens, provider keys, message bodies, personal server addresses, and account IDs must not enter source, screenshots, logs, issues, or release metadata.

## Provider privacy

Each STT provider has its own retention, training, regional, and account policies. Users choose and authenticate that provider themselves. Queued providers may retain uploaded audio and job results longer than direct transcription calls.
