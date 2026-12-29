# OmniChat Bridge

This is the bridge for the OmniChat relay, which is hosted for OmniChat on Even Hub. It runs on the computer that has Beeper Desktop and connects it to OmniChat on your phone and Even G2, from home or anywhere else, with no ports to open and no VPN.

You can also run the whole thing yourself: host the relay from `relay/`, put its address in `src/relay/origin.ts` and in the network whitelist in `app.json`, then build this Bridge (`bun run build`) and your own OmniChat `.ehpk` (`npm run pack`).

## Install

1. Install [Beeper Desktop](https://www.beeper.com), sign in, and turn on **Settings → Integrations → Allow connections**.
2. Download OmniChat Bridge for your computer from the [latest release](https://github.com/ARCANGEL0/OmniChat/releases/latest) and open it:
   - **macOS:** the app isn't signed yet. The first time, right-click it and choose **Open**, or allow it in **System Settings → Privacy & Security**.
   - **Windows:** if SmartScreen warns you, choose **More info → Run anyway**.
   - **Linux:** `chmod +x omnichat-bridge-linux-x64 && ./omnichat-bridge-linux-x64`.
3. A page opens in your browser. Select **Sign in with Beeper**, or paste an access token.
4. In OmniChat on your phone, tap **Scan pairing code** and point the camera at the code on that page.

Keep the Bridge running while you use OmniChat. Tick **Start OmniChat Bridge when I log in** so you don't have to think about it. Opening the app again while it runs just brings the page back.

## What it does with your data

- The pairing code holds a secret that only your computer and your phone know. Every message between them is encrypted with keys made from it (XChaCha20-Poly1305), and the relay in between can't read them. It only sees a room id, sizes and timing.
- Your Beeper token stays on this computer, in the Bridge's settings file, readable only by your user. The phone never gets it.
- The phone can only call Beeper Desktop's `/v1` API through the Bridge, plus the custom speech or AI endpoint you set in OmniChat, if any.
- While a phone is connected, the Bridge listens to Beeper Desktop's live events and passes them on, so the phone hears about new messages without asking every few seconds.
- **Make a new pairing code** on the page cuts off every phone paired with the old one.

Settings live in `~/Library/Application Support/OmniChat Bridge` (macOS), `%APPDATA%\OmniChat Bridge` (Windows) or `~/.config/omnichat-bridge` (Linux).

## Develop

Needs [Bun](https://bun.sh) and the repo's root dependencies (`npm ci` at the root, for the shared crypto in `../src/relay`).

```sh
bun install
bun test                # handler, sign-in, page, and the relay link against a fake relay
bun start               # run from source
bun run build           # one executable per platform in dist/
bun scripts/phone.ts "<pairing code>" /v1/accounts   # act as the phone against a running Bridge
```

To point the Bridge at another Beeper, edit `beeperUrl` in its settings file (the mock server from `OMNICHAT_MOCK_BEEPER=1 npm run dev` answers at `http://127.0.0.1:5173` with the token `demo-token`).
