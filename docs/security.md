# Security

- Never bundle credentials. User-entered secrets remain in local app configuration and are never written to logs or synthetic fixtures.
- Beeper and provider errors are classified without response bodies, Authorization headers, or token-bearing URLs.
- Network permission and browser CORS are independent requirements. Use HTTPS outside a trusted private network.
- `BeeperClient` enforces HTTP(S), strips embedded query/hash data from configured base URLs, applies request timeouts, and encodes path parameters.
- Do not automatically retry non-idempotent sends. Duplicate archive taps are coalesced; duplicate recording start/stop transitions are guarded.
- PCM is bounded by a 120-second production recording cap and cleared on cancellation or confirmed send. Hardware capture is stopped on cancel, navigation, and teardown.
- Attachment URLs are restricted to HTTP, HTTPS, and blob protocols. Message text is rendered as text, never injected HTML.
- The relay admits a socket only after it presents the room token (stored as a SHA-256 hash; only the Bridge can create a room) and logs no payload, room id or IP address. It forwards sealed frames between the Bridge and phones and can't open them. Each connection agrees on fresh X25519 keys, authenticated by the pairing keys and forgotten when it ends, and frames carry rising sequence numbers, so the relay can't replay, reorder or reflect frames, and recorded traffic stays unreadable even if a pairing secret leaks later.
- The Bridge serves only Beeper's `/v1` REST API to paired phones and injects the token itself. It has no web page: it dials out to the relay and to Beeper on the same computer, and the only thing it ever listens on is a one-time 127.0.0.1 address for Beeper's sign-in answer. Its settings file is readable only by the user's account, and its libraries are installed pinned and hash-checked.
- `app.json` whitelists exact origins only: the relay and the preset providers. `npm run check:urls` fails a build that carries any other URL; `tests/manifest.test.ts` keeps the whitelist equal to what the code calls.
- Even Hub builds remain Private. Public review, publication, and beta promotion require separate explicit authorization and real-device validation.

## Remaining verification

Pair on a real G2 with a private build over mobile data, lock the phone for 5 minutes, and confirm the camera scan reads the Bridge's QR code before submitting for review.
