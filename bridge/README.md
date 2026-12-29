# OmniChat Bridge

OmniChat Bridge runs on the computer that has Beeper Desktop and connects it to OmniChat on your phone and Even G2, from home or anywhere else, with no ports to open and no VPN. It talks to your phone through my relay at `omni-relay.arcangelo.net`; `relay/README.md` explains what happens there.

## Install

1. Install [Beeper Desktop](https://www.beeper.com), sign in, and turn on **Settings → Integrations → Allow connections**.
2. Download the Bridge for your computer from the [latest release](https://github.com/ARCANGEL0/OmniChat/releases/latest):
   - **macOS with an Apple chip (M1 or newer):** `OmniChat-Bridge-macOS-Apple-Silicon.zip`. **Intel Mac:** `OmniChat-Bridge-macOS-Intel.zip`. Unzip it and move **OmniChat Bridge** to Applications. The first time, right-click it and choose **Open**, because it isn't from the App Store.
   - **Windows:** `OmniChat-Bridge-Windows.exe`. If SmartScreen warns you, choose **More info**, then **Run anyway**.
   - **Linux:** `OmniChat-Bridge-Linux-x64.tar.gz` (or `arm64`). Extract it and run `./omnichat-bridge`.
3. A page opens in your browser. Select **Sign in with Beeper** and approve it in Beeper, or paste an access token.
4. In OmniChat on your phone, tap **Scan pairing code** and point the camera at the code on that page.

Keep the Bridge running while you use OmniChat. Tick **Start OmniChat Bridge when I log in** so you don't have to think about it. Opening the Bridge again while it runs just brings the page back.

## What it does with your data

- The pairing code holds a secret that only your computer and your phone know. Every time they connect, they agree on fresh keys with it and encrypt everything between them (XChaCha20-Poly1305). The relay in between can't read any of it.
- Your Beeper login stays on this computer, in the Bridge's settings file, readable only by your user. The phone never gets it.
- The phone can only ask the Bridge for Beeper Desktop's `/v1` API, plus the custom speech or AI server you set in OmniChat, if any. `src/handler.ts` is the whole list.
- While your phone is connected, the Bridge passes on Beeper's live events, so new messages show up right away.
- **Make a new pairing code** on the page cuts off every phone paired with the old one.

Settings live in `~/Library/Application Support/OmniChat Bridge` (macOS), `%APPDATA%\OmniChat Bridge` (Windows) or `~/.config/omnichat-bridge` (Linux).

## Develop

Needs [Bun](https://bun.sh) and the repo's root dependencies (`npm ci` at the root, for the shared encryption in `../src/relay`).

```sh
bun install
bun test                         # handler, sign-in, page, Beeper status, and the relay link against a fake relay
bun start                        # run from source
bun scripts/package.ts linux     # or windows, or macos (on a Mac): the downloads, in release/
bun scripts/phone.ts "<pairing code>" /v1/accounts   # act as the phone against a running Bridge
```

To point the Bridge at another Beeper, edit `beeperUrl` in its settings file (the mock server from `OMNICHAT_MOCK_BEEPER=1 npm run dev` answers at `http://127.0.0.1:5173` with the token `demo-token`).

Pushing a tag like `bridge-v0.1.0` builds and publishes the downloads for all three systems.
