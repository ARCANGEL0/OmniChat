# What happens on omni-relay.arcangelo.net

OmniChat on your phone needs to reach Beeper Desktop on your computer, wherever you are. Beeper only listens on your own computer, and the Even app only lets OmniChat talk to a fixed list of addresses. So I run a small relay at `omni-relay.arcangelo.net`, under my own domain. Your phone and OmniChat Bridge on your computer both connect to it, and it passes messages between them.

This page explains what the relay does with your data. All the code it describes is in this repository, so you don't have to take my word for it.

## How a message travels

1. You run OmniChat Bridge on the computer that runs Beeper. It signs in to Beeper through Beeper's own approval screen, or with a token you paste, and that login stays on your computer.
2. You pair: the Bridge shows a random secret as a QR code that your phone scans, or your phone shows one as a code that you type into the Bridge. Either way the secret goes straight from one screen to the other and is never sent anywhere, and that includes my relay.
3. From that secret, your phone and your computer each work out the same room id and room password, so they can find each other on the relay.
4. Every time they connect, they also agree on fresh encryption keys (X25519), using the pairing secret to make sure they're talking to each other and nobody in between.
5. Everything they send each other is encrypted on the device before it leaves (XChaCha20-Poly1305). The relay only forwards encrypted packets.
6. When your phone asks for a chat, the Bridge asks Beeper Desktop on your computer and sends the answer back the same way. New messages arrive the same way, as soon as Beeper reports them.

## What the relay can and can't see

| The relay can't see | The relay can see |
|---|---|
| Message text, photos, voice notes and files | That a room is connected, and when |
| Contacts, chat names, which networks you use | How many packets pass and how big they are |
| Your Beeper login | The IP addresses that connect |
| Your pairing secret and the encryption keys | The room id and room password, which unlock nothing |

## What it keeps

- For each paired computer: a fingerprint (hash) of the room id, a fingerprint of the room password, and the day the room was last used. A room nobody uses for 90 days is deleted.
- One number per day: the total traffic through the relay.
- Nothing else. No messages, no contacts, no media, no IP addresses. Its logs never say who connected or which room.
- Nothing waits on the server. If your computer is off, a request fails right away instead of being stored for later.

## What it can't do, even if someone broke into it

- Read your messages. The keys exist only on your phone and your computer, and they change every time they connect.
- Read old traffic later. The keys of a connection are thrown away when it ends, so a recording of the encrypted traffic stays unreadable, even to someone who later gets your pairing secret.
- Change a message, replay it, or deliver it to someone else's computer. Every packet is sealed and numbered, and a changed, repeated or misdirected packet is rejected. The worst a broken relay can do is drop or delay traffic.

If you think someone saw your pairing code, press Enter in the Bridge and choose **Pair a new phone**. That cuts off every phone using the old one.

## Check it yourself

- `relay/src/server.ts` is the whole relay: rooms and forwarding.
- `relay/src/store.ts` is everything it writes to disk.
- `src/relay/` is the encryption your phone and the Bridge both use. The relay doesn't include it.
- `bridge/omnichat_bridge/requests.py` lists the only things a phone can ask your computer to do: call Beeper Desktop's API, or call the speech or AI server you set up yourself.

## Running your own

The relay is a small Bun server in `relay/src`, and `relay/compose.yaml` runs it with Docker. To use your own instead of mine, serve it on a hostname you control, put that hostname in `src/relay/origin.ts`, in `bridge/omnichat_bridge/protocol.py` and in the network whitelist in `app.json`, then build your own Bridge download (`python3 bridge/package.py`) and your own OmniChat package (`npm run pack`).
