# Privacy

OmniChat is a client for infrastructure selected by each user. There is no OmniChat-operated message server.

## Data paths

- Beeper chats and messages travel between the Even WebView and the configured Beeper Desktop server, directly or through the user's relay.
- Voice notes are uploaded to the selected Beeper chat only after an explicit **Send audio** action.
- **Transcribe** sends the current recording to the selected STT provider. Text is sent only after **Send text**.
- The provider connection test sends one second of silence, not a personal recording.
- Route and provider settings persist through the Even bridge where available. No encryption guarantee is implied for local storage.

## Repository hygiene

Fixtures use fictional identities and example domains. Real access tokens, provider keys, message bodies, personal server addresses, and account IDs must not enter source, screenshots, logs, issues, or release metadata.

## Provider privacy

Each STT provider has its own retention, training, regional, and account policies. Users choose and authenticate that provider themselves. Queued providers may retain uploaded audio and job results longer than direct transcription calls.
