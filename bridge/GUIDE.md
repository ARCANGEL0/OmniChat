# OmniChat Bridge

OmniChat Bridge connects Beeper on your computer to OmniChat on your phone and Even G2. It runs in a terminal window, talks to Beeper on the same computer, and reaches your phone through my relay at `omni-relay.arcangelo.net`. Everything between your phone and your computer is encrypted with keys only those two have.

It's a small Python program you can read: `server.py` starts it, and the folder `omnichat_bridge` holds the rest.

## What you need

- **Beeper**, signed in, with your networks connected:
  - **Beeper Desktop** on Windows, macOS or Linux, with **Settings → Integrations → Allow connections** turned on, or
  - **Beeper Server** on a headless machine, installed with Beeper's command-line tool.
- **Python 3.9 or newer** on the same computer.
- The **OmniChat** app from Even Hub on your phone.

## 1. Install Python (only if you don't have it)

- **Windows:** download it from [python.org](https://www.python.org/downloads/). In the installer, tick **Add python.exe to PATH** before you press Install.
- **macOS:** download it from [python.org](https://www.python.org/downloads/), or type `python3` in Terminal and accept the offer to install the developer tools.
- **Linux:** it's almost always there already. On Debian or Ubuntu, also run `sudo apt install python3-venv`.

To check, open a terminal and type `python3 --version` (on Windows, `py --version`).

## 2. Download and start the Bridge

1. Download `OmniChat-Bridge-<version>.zip` from the [latest release](https://github.com/ARCANGEL0/OmniChat/releases/latest) and extract it anywhere you like.
2. Start it:
   - **Windows:** double-click **Start OmniChat Bridge.bat**. If Windows asks, choose **More info**, then **Run anyway**.
   - **macOS:** double-click **Start OmniChat Bridge.command**. The first time, macOS may say it can't check the developer, because it isn't from the App Store: open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**. (On macOS 14 and older, right-click it and choose **Open**.) Or skip the launcher and run `python3 server.py` in Terminal.
   - **Linux, or any terminal:** open the folder in a terminal and run `python3 server.py`.

The first start takes about half a minute: it puts the few libraries it needs (PyNaCl for the encryption, websockets, rich, questionary, segno) into a folder called `.omnichat-env` next to `server.py`. Nothing is installed anywhere else, and every library is checked against a fixed fingerprint before it's used. Later starts are instant.

## 3. Sign in to Beeper

The Bridge asks how you want to sign in:

- **Sign in with Beeper** opens your browser. Approve **OmniChat Bridge** in Beeper Desktop and come back to the terminal. If no browser opens, open the link it prints.
- **Paste an access token** is for Beeper Server, or a computer without a browser. Beeper Server only accepts the sign-in session token that Beeper's command-line tool gives you when you set the server up; paste that. On Beeper Desktop you can also create a token under **Settings → Integrations → Approved connections → +**.

If you already use `BEEPER_ACCESS_TOKEN` and `BEEPER_DESKTOP_BASE_URL` with Beeper's command-line tool, the Bridge reads them too and skips this step.

## 4. Pair your phone

Choose the same option in the Bridge and in OmniChat on your phone:

- **Pair by QR code:** the Bridge draws a QR code in the terminal. In OmniChat, tap **Scan QR code** and point the camera at it.
- **Pair by code:** in OmniChat, tap **Pair with a code**. OmniChat shows a 24-character code; type it into the Bridge. Capital letters, spaces and dashes don't matter.

When it says **Paired. Your phone is connected.**, your networks appear in OmniChat and on your glasses.

## While it runs

The Bridge shows a small panel: Beeper, the relay and how many phones are connected. Press **Enter** for options:

- **Pair a new phone** makes a new pairing and cuts off any phone that used the old one.
- **Sign in to Beeper again** if Beeper signed you out.
- **Quit**, or press **Ctrl+C**.

Keep it running while you use OmniChat. If you close it, OmniChat shows **Computer offline** until you start it again.

## Keep it running on its own

The Bridge has to be signed in and paired once in a terminal. After that it can run without one, writing short log lines instead of the panel.

- **Windows:** press **Win+R**, type `shell:startup`, and put a shortcut to **Start OmniChat Bridge.bat** in that folder.
- **macOS:** add **Start OmniChat Bridge.command** under **System Settings → General → Login Items**.
- **Linux desktop or server:** a systemd user service. Save this as `~/.config/systemd/user/omnichat-bridge.service`, with the path changed to where you extracted the Bridge:

  ```ini
  [Unit]
  Description=OmniChat Bridge
  After=network-online.target

  [Service]
  WorkingDirectory=%h/OmniChat-Bridge
  ExecStart=/usr/bin/python3 server.py
  Restart=on-failure

  [Install]
  WantedBy=default.target
  ```

  Then run `systemctl --user enable --now omnichat-bridge` (and `loginctl enable-linger` on a server, so it runs while you're logged out). `journalctl --user -u omnichat-bridge -f` shows its log.
- **Any server, quickly:** `tmux new -s omnichat`, run `python3 server.py`, then press **Ctrl+B** and **D** to leave it running.

## Update or remove it

- **Update:** download the new zip and replace the folder. Your pairing and Beeper sign-in are kept.
- **Remove:** delete the folder, then delete the settings folder: `~/.config/omnichat-bridge` on Linux, `~/Library/Application Support/OmniChat Bridge` on macOS, `%APPDATA%\OmniChat Bridge` on Windows.

## If something's not working

- **"needs Python 3.9 or newer":** install a newer Python (step 1).
- **"Python's venv module is missing":** on Debian or Ubuntu, run `sudo apt install python3-venv`.
- **"Couldn't download the libraries":** the first start needs internet. Check the connection and start it again.
- **Beeper "not answering":** open Beeper Desktop and turn on **Settings → Integrations → Allow connections**, or check that Beeper Server is running.
- **"No phone showed up with that code yet":** check the code in OmniChat and type it again.
- **"OmniChat Bridge is already running":** another copy is open somewhere; use that one, or close it first.
- **macOS says the developer can't be verified:** open **System Settings → Privacy & Security** and choose **Open Anyway**, or run `python3 server.py` in Terminal.
- **The first start was interrupted, or something seems broken:** delete the `.omnichat-env` folder next to `server.py` and start again.

## What it does with your data

- Your Beeper sign-in stays on this computer, in a settings file only your user can read. Your phone never gets it.
- The pairing secret goes straight from one screen to the other, as the QR code or the typed code, and never through the relay. It stays visible in the terminal until you close or clear that window.
- A phone can only ask for Beeper's `/v1` API, plus the speech or AI server you set up yourself in OmniChat. `omnichat_bridge/requests.py` is the whole list.
- The Bridge never prints or logs your messages, contacts or tokens.

[What happens on omni-relay.arcangelo.net](https://github.com/ARCANGEL0/OmniChat/blob/main/relay/README.md) explains the relay side.
