# Testing

## Automated checks

```bash
npm run type-check
npm run lint
npm test
npm run build
evenhub pack app.json dist --sdk-ver 0.0.16 -o omnichat.ehpk
```

Unit/integration coverage includes Beeper payloads and redaction, account isolation, archive races, navigation restoration, phone accessibility and send failure, attachment URL filtering, glasses contracts/events/remounts, recorder state transitions, provider adapters, and relay allowlisting.

## Simulator

Start the synthetic fixture with `OMNICHAT_MOCK_BEEPER=1 VITE_OMNICHAT_DEMO=1 npm run dev`.

Navigation:

```bash
xvfb-run -a npx evenhub-simulator --automation-port 9898 http://127.0.0.1:5173
npm run test:simulator
```

Voice:

```bash
xvfb-run -a npx evenhub-simulator --aid alsa:null --automation-port 9898 http://127.0.0.1:5173
npm run test:simulator:voice
```

The flows verify network/chat/conversation navigation, archive and archive filters, Change app, PCM capture, transcription/review/text send, and OGG/Opus audio upload/send. Demo capture stops after two seconds to avoid zero-sample console starvation; production tap-to-stop is unit-tested.

## Real-device checklist

- Blank setup, wrong token, unreachable host, CORS failure, and valid custom Beeper server.
- WhatsApp, Discord, Telegram, Signal, and one unknown network; two accounts of one protocol.
- Active/archive/unarchive on a user-designated safe chat.
- Long messages, media, group sender labels, outgoing direction, and menu preservation.
- Real microphone start/stop, denial, background/lock, recording cancellation, and voice-note playback on target networks.
- Each configured STT preset/custom endpoint with the user's own credentials and network support.
- Locked-phone beta build for at least five minutes; foreground restore and root exit behavior.
- Relay connection through `omni-relay.arcangelo.net` on the target Even App version, over Wi-Fi and mobile data.

Hardware checks are not claimed by simulator verification. Public release and `1.0.0` require completing this checklist.
