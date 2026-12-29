<p align="center">
  <img src="docs/assets/omnichat-logo.svg" width="112" alt="OmniChat logo">
</p>

<h1 align="center">OmniChat</h1>

<p align="center">Every Beeper chat on your phone and your Even G2 glasses, each network in its own place.</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.5.0-f5b74e?style=flat-square" alt="Version 0.5.0">
  <img src="https://img.shields.io/badge/Even%20Realities-G2-141416?style=flat-square" alt="Even Realities G2">
  <img src="https://img.shields.io/badge/works%20with-Beeper%20Desktop-6f5cff?style=flat-square" alt="Works with Beeper Desktop">
  <img src="https://img.shields.io/badge/end--to--end-encrypted-2f9e5a?style=flat-square" alt="End-to-end encrypted">
  <a href="https://github.com/ARCANGEL0/OmniChat/releases/latest"><img src="https://img.shields.io/github/v/release/ARCANGEL0/OmniChat?filter=bridge-v*&label=Bridge&style=flat-square&color=f5b74e" alt="OmniChat Bridge release"></a>
  <img src="https://img.shields.io/badge/license-all%20rights%20reserved-555555?style=flat-square" alt="All rights reserved">
</p>

<p align="center">
  <img src="docs/screenshots/readme/glasses-networks.png" width="400" alt="Networks on the glasses">
  <img src="docs/screenshots/readme/glasses-conversation.png" width="400" alt="A conversation on the glasses">
</p>

OmniChat brings WhatsApp, Telegram, Signal, Discord and every other network you use in [Beeper](https://www.beeper.com) to the Even G2. Instead of one long inbox, each account gets its own space: pick a network, pick a chat, read it on your glasses and reply by voice, without taking your phone out.

## Features

- **A space per account.** WhatsApp, Telegram, Signal, Discord and the rest each get their own chat list, with active and archived chats kept apart.
- **Real conversations on the glasses.** Photos, GIFs, stickers, voice notes and files show up inline, along with reactions and replies.
- **Reply by voice.** Record a voice note, or have it transcribed, read it over, tidy it up with AI if you like, and send it as text.
- **Live.** New messages show up the moment Beeper gets them, on the phone and on the glasses, even with the phone locked.
- **End-to-end encrypted.** Your messages travel encrypted between your phone and your own computer. Nobody in between can read them, me included.
- **A demo built in.** Try it with sample chats before setting anything up.

<p align="center">
  <img src="docs/screenshots/readme/phone-networks.png" width="200" alt="Networks on the phone">
  <img src="docs/screenshots/readme/phone-chats.png" width="200" alt="A chat list on the phone">
  <img src="docs/screenshots/readme/phone-conversation.png" width="200" alt="A conversation on the phone">
</p>

## How it works

```
Even G2  ◄──►  OmniChat on your phone  ◄──►  omni-relay.arcangelo.net  ◄──►  OmniChat Bridge  ◄──►  Beeper Desktop
                                                                              (on your computer)
```

Beeper Desktop keeps your chats on your own computer. OmniChat Bridge, a small app next to it, connects your computer to OmniChat on your phone through my relay, so it works at home or on mobile data with nothing to set up on your router. Everything between your phone and your computer is encrypted with keys only those two have, and fresh keys are agreed every time they connect.

[What happens on omni-relay.arcangelo.net](relay/README.md) explains exactly what the relay can see and what it keeps.

## Installation

You'll need:

- Even G2 glasses and the Even Realities app on your phone.
- A computer that stays on while you use OmniChat: macOS, Windows or Linux.
- A Beeper account with your networks connected.

### 1. Set up Beeper Desktop

1. Download Beeper Desktop from [beeper.com](https://www.beeper.com) and install it on your computer.
2. Sign in and connect the networks you want (WhatsApp, Telegram, Signal and so on) in Beeper.
3. In Beeper, open **Settings → Integrations** and turn on **Allow connections**.

### 2. Install OmniChat Bridge

Download the Bridge for your computer from the [latest release](https://github.com/ARCANGEL0/OmniChat/releases/latest):

| Computer | File | First run |
|---|---|---|
| Mac with an Apple chip (M1 or newer) | `OmniChat-Bridge-macOS-Apple-Silicon.zip` | Unzip it, move **OmniChat Bridge** to Applications, then right-click it and choose **Open** |
| Mac with an Intel chip | `OmniChat-Bridge-macOS-Intel.zip` | Same as above |
| Windows | `OmniChat-Bridge-Windows.exe` | Open it. If SmartScreen warns you, choose **More info**, then **Run anyway** |
| Linux | `OmniChat-Bridge-Linux-x64.tar.gz` (or `arm64`) | Extract it and run `./omnichat-bridge` |

### 3. Sign in to Beeper on the Bridge

When the Bridge starts, it opens a page in your browser.

1. Choose **Sign in with Beeper** and approve OmniChat Bridge in Beeper. Allow it to send messages if you want to reply from OmniChat.
2. The page now shows a pairing code: a QR code with a typed version under it.
3. Tick **Start OmniChat Bridge when I log in**, so it's always there when you need it.

### 4. Install OmniChat on your phone

1. Open the Even Realities app and go to **Even Hub**.
2. Find **OmniChat** and install it.
3. Open OmniChat. The first screen asks you to connect your computer.

### 5. Pair your phone with your computer

1. In OmniChat, tap **Scan pairing code** and point your phone's camera at the code on the Bridge page. You can also type the code instead.
2. After a second or two, your networks appear on the phone and on the glasses.

That's it. From now on OmniChat connects by itself whenever your computer and the Bridge are on.

### 6. Voice replies (optional)

To have voice replies transcribed, open **Settings** in OmniChat and choose a speech-to-text provider with your own API key. You can also add an AI provider to tidy up a transcript before you send it. Without these, you can still send voice notes as they are.

## Using it on the glasses

<p align="center">
  <img src="docs/screenshots/readme/glasses-chats.png" width="400" alt="A chat list on the glasses">
  <img src="docs/screenshots/readme/glasses-voice.png" width="400" alt="Reviewing a voice reply on the glasses">
</p>

| Where | Swipe | Tap | Double-tap | Hold |
|---|---|---|---|---|
| Networks | Move between networks | Open one | Exit OmniChat | Menu |
| Chat list | Move between chats | Open the chat | Back to networks | Menu: change app, show archived |
| Conversation | Move between messages | Start or stop a voice reply | Back to the chat list | Act on a message: reply, view an image |
| After recording | Choose an action | Confirm | Cancel | |

After you stop recording, choose **Send audio**, **Transcribe** or **Cancel**; nothing is sent until you say so.

## If something's not working

- **"Computer offline"**: the Bridge isn't running, or your computer is asleep. Open OmniChat Bridge.
- **"Beeper not running"**: open Beeper Desktop on your computer.
- **"Beeper signed out"**: open the Bridge page and sign in to Beeper again.
- **"Relay paused"**: the relay is down for maintenance for a moment. OmniChat reconnects by itself.
- **Lost your phone, or think someone saw your pairing code?** Choose **Make a new pairing code** on the Bridge page. That cuts off every phone using the old one; pair your phone again with the new code.

## Privacy

- Your messages are encrypted on your phone and can only be opened by your own computer, and the other way round.
- The relay stores no messages, contacts or media, and keeps no IP addresses.
- Your Beeper login never leaves your computer.
- Speech and AI providers only get your voice or text when you use them, with your own key.

More in [docs/privacy.md](docs/privacy.md) and [relay/README.md](relay/README.md).

## Development

```sh
npm install
OMNICHAT_MOCK_BEEPER=1 VITE_OMNICHAT_DEMO=1 npm run dev   # the app with sample chats, no Beeper needed
npm test
npm run pack                                              # builds omnichat.ehpk for Even Hub
```

The Bridge and the relay have their own instructions in [bridge/README.md](bridge/README.md) and [relay/README.md](relay/README.md).

## License

Copyright © 2026 ARCANGEL0. All rights reserved. You can read the code and build it for your own personal use; see [LICENSE](LICENSE).
