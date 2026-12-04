# Security

- Never bundle credentials. User-entered secrets remain in local app configuration and are never written to logs or synthetic fixtures.
- Beeper and provider errors are classified without response bodies, Authorization headers, or token-bearing URLs.
- Network permission and browser CORS are independent requirements. Use HTTPS outside a trusted private network.
- `BeeperClient` enforces HTTP(S), strips embedded query/hash data from configured base URLs, applies request timeouts, and encodes path parameters.
- Do not automatically retry non-idempotent sends. Duplicate archive taps are coalesced; duplicate recording start/stop transitions are guarded.
- PCM is bounded by a 120-second production recording cap and cleared on cancellation or confirmed send. Hardware capture is stopped on cancel, navigation, and teardown.
- Attachment URLs are restricted to HTTP, HTTPS, and blob protocols. Message text is rendered as text, never injected HTML.
- The optional Worker requires Bearer authentication and exact upstream origins. It is not an open proxy and has no credential or payload logging.
- Even Hub builds remain Private. Public review, publication, and beta promotion require separate explicit authorization and real-device validation.

## Remaining verification

Pack-time acceptance of `*` and `https://*.workers.dev` does not establish runtime wildcard behavior on every Even App version. Test custom origins and relay access on real hardware before claiming universal support.
