"""The Bridge from start to finish: sign in to Beeper, pair a phone, then keep the relay link up."""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses
import os
import socket
import sys
import threading
from pathlib import Path
from typing import Mapping

from . import VERSION
from .beeper import Beeper
from .link import RelayLink
from .protocol import RELAY_ORIGIN, create_pairing_secret, from_base32, pairing_code, room_keys, to_base32
from .settings import Settings, SettingsError, beeper_token, beeper_url, load_settings, save_settings, settings_dir
from .signin import SignInError, sign_in
from .ui import NoTerminal, PlainLog, Prompter, StatusPanel, TerminalPrompter, is_interactive

#: Held while the Bridge runs, so a second copy can't fight the first over the same room.
LOCK_PORT = 23380
#: How long to wait for a phone after a typed code before suggesting a typo.
CODE_WAIT = 60
#: How long a closing link may take before it is cut off.
STOP_WAIT = 5

PAIR_CHOICES = [
    ("qr", "Pair by QR code", "Choose the same in OmniChat."),
    ("code", "Pair by code", "Choose the same in OmniChat."),
]
SIGN_IN_CHOICES = [
    ("browser", "Sign in with Beeper", "Opens your browser; approve OmniChat Bridge in Beeper."),
    ("token", "Paste an access token", "For Beeper Server (the token from its setup), or a computer without a browser."),
]
OPTIONS = [
    ("keep", "Keep running", ""),
    ("pair", "Pair a new phone", "Phones paired before are cut off."),
    ("signin", "Sign in to Beeper again", ""),
    ("quit", "Quit", ""),
]


class Bridge:
    """Holds the settings and the running relay link, and replaces the link when the pairing changes."""

    def __init__(self, settings: Settings, prompter: Prompter, directory: Path, env: Mapping[str, str], origin: str = RELAY_ORIGIN):
        self.settings = settings
        self.prompter = prompter
        self.directory = directory
        self.env = env
        self.origin = origin
        self.link: RelayLink | None = None
        self.on_change = lambda: None
        self._running: asyncio.Future | None = None

    def beeper(self) -> Beeper:
        return Beeper(beeper_url(self.settings, self.env), lambda: beeper_token(self.settings, self.env))

    def start(self) -> None:
        keys = room_keys(from_base32(self.settings.secret))
        self.link = RelayLink(self.origin, keys, self.beeper(), on_change=lambda: self.on_change())
        self._running = asyncio.ensure_future(self.link.run())

    async def stop(self) -> None:
        if self.link is None:
            return
        self.link.stop()
        try:
            await asyncio.wait_for(asyncio.shield(self._running), STOP_WAIT)
        except asyncio.TimeoutError:
            # Still dialling a relay that doesn't answer: give up on it rather than hang.
            self._running.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._running

    async def pair(self, mode: str) -> None:
        """Pairs a phone by QR or by code and returns once it has connected."""
        while True:
            await self.stop()
            self.settings = await pair(mode, self.settings, self.prompter, self.directory)
            self.start()
            self.prompter.say("Waiting for your phone…")
            while not await wait_for_phone(self.link, CODE_WAIT if mode == "code" else None):
                if self.link.reached_relay:
                    break
                # Nothing to do with the code: keep it, and pair as soon as the relay is back.
                reason = self.link.last_error or "no answer yet"
                self.prompter.say(f"Can't reach the OmniChat relay ({reason}). Check this computer's internet connection; I'll keep trying.", "warn")
            else:
                self.prompter.say("Paired. Your phone is connected.", "ok")
                return
            self.prompter.say("No phone showed up with that code yet. Check it and try again.", "warn")


async def pair(mode: str, settings: Settings, prompter: Prompter, directory: Path) -> Settings:
    """A new pairing secret, saved: made here for a QR code, or typed in from OmniChat."""
    if mode == "qr":
        secret = create_pairing_secret()
        prompter.show_qr(pairing_code(secret))
        prompter.say("Open OmniChat on your phone, choose Scan QR code and point it here.")
    else:
        secret = await prompter.ask_code("Pairing code shown in OmniChat:")
    settings = dataclasses.replace(settings, secret=to_base32(secret))
    save_settings(settings, directory)
    return settings


async def wait_for_phone(link: RelayLink, timeout: float | None = 60) -> bool:
    loop = asyncio.get_running_loop()
    deadline = None if timeout is None else loop.time() + timeout
    while link.handshakes == 0:
        if deadline is not None and loop.time() > deadline:
            return False
        await asyncio.sleep(0.1)
    return True


async def ensure_signed_in(settings: Settings, prompter: Prompter, env: Mapping[str, str], directory: Path, again: bool = False) -> Settings:
    """Makes sure the Bridge has a Beeper token that works. BEEPER_ACCESS_TOKEN, when set, is used as is."""
    if env.get("BEEPER_ACCESS_TOKEN"):
        return settings
    url = beeper_url(settings, env)
    if settings.beeper_token and not again:
        status = await Beeper(url, lambda: settings.beeper_token).status()
        if status != "signed-out":
            return settings
    while True:
        method = await prompter.choose("How do you want to sign in to Beeper?", SIGN_IN_CHOICES)
        if method == "browser":
            try:
                token, client_id = await sign_in(url, settings.beeper_client_id, on_link=lambda link: prompter.say(f"If no browser opened, open this link on this computer: {link}"))
            except SignInError as error:
                prompter.say(str(error), "error")
                continue
            settings = dataclasses.replace(settings, beeper_token=token, beeper_client_id=client_id)
        else:
            token = await prompter.ask_token("Beeper access token:")
            status = await Beeper(url, lambda: token).status()
            if status == "signed-out":
                prompter.say("Beeper didn't accept that token.", "error")
                continue
            if status == "unreachable":
                prompter.say(f"Beeper isn't answering at {url} right now; I'll use the token once it is.", "warn")
            settings = dataclasses.replace(settings, beeper_token=token)
        save_settings(settings, directory)
        prompter.say("Signed in to Beeper.", "ok")
        return settings


async def run_bridge(prompter: Prompter, interactive: bool, env: Mapping[str, str], directory: Path, origin: str = RELAY_ORIGIN) -> int:
    try:
        settings = load_settings(directory)
    except SettingsError as error:
        prompter.say(str(error), "error")
        return 1
    if not interactive and (not settings.secret or not beeper_token(settings, env)):
        prompter.say("Run python server.py in a terminal once to sign in and pair.", "error")
        return 1

    bridge = Bridge(settings, prompter, directory, env, origin)
    try:
        if interactive:
            prompter.say(f"OmniChat Bridge {VERSION}")
            bridge.settings = await ensure_signed_in(bridge.settings, prompter, env, directory)
            if not bridge.settings.secret:
                await bridge.pair(await prompter.choose("How do you want to pair your phone?", PAIR_CHOICES))
            else:
                bridge.start()
            await keep_running(bridge)
        else:
            log_changes(bridge)
            bridge.start()
            await asyncio.Event().wait()
        return 0
    except NoTerminal:
        prompter.say("Run python server.py in a terminal once to sign in and pair.", "error")
        return 1
    finally:
        await bridge.stop()


async def keep_running(bridge: Bridge) -> None:
    """Shows the status panel until Enter, then the options, until the user quits."""
    prompter = bridge.prompter
    while True:
        panel = StatusPanel(getattr(prompter, "console", None))
        bridge.on_change = lambda: panel.update(bridge.link.state, bridge.link.beeper_status, bridge.link.phones, bridge.link.last_error)
        bridge.on_change()
        try:
            if not await enter_pressed():
                await asyncio.Event().wait()  # No keyboard (stdin closed): just keep running.
        finally:
            bridge.on_change = lambda: None
            panel.stop()
        choice = await prompter.choose("What would you like to do?", OPTIONS)
        if choice == "quit":
            return
        if choice == "pair":
            await bridge.pair(await prompter.choose("How do you want to pair your phone?", PAIR_CHOICES))
        elif choice == "signin":
            bridge.settings = await ensure_signed_in(bridge.settings, prompter, bridge.env, bridge.directory, again=True)
            bridge.link.reconnect()


async def enter_pressed() -> bool:
    """Waits for one line on stdin in a daemon thread, so Ctrl+C never waits on the keyboard."""
    loop = asyncio.get_running_loop()
    line: asyncio.Future = loop.create_future()

    def read() -> None:
        text = sys.stdin.readline()
        loop.call_soon_threadsafe(lambda: line.done() or line.set_result(text))

    threading.Thread(target=read, daemon=True).start()
    return bool(await line)


def log_changes(bridge: Bridge) -> None:
    """Plain lines for each change of state; never names, messages or secrets."""
    shown = {}
    relay_words = {"online": "connected", "connecting": "connecting", "offline": "reconnecting", "paused": "paused by the relay", "unauthorized": "pairing refused; pair again in a terminal"}

    def changed() -> None:
        link = bridge.link
        relay = relay_words.get(link.state, link.state)
        if link.state == "offline" and link.last_error:
            relay = f"{relay} ({link.last_error})"
        for key, value in (("Relay", relay), ("Beeper", link.beeper_status), ("Phones connected", link.phones)):
            if value is not None and shown.get(key) != value:
                shown[key] = value
                bridge.prompter.say(f"{key}: {value}")

    bridge.on_change = changed


def hold_instance_lock(port: int = LOCK_PORT) -> socket.socket | None:
    lock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        lock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        lock.bind(("127.0.0.1", port))
    except OSError:
        lock.close()
        return None
    return lock


def main(argv: list[str]) -> int:
    if "--version" in argv:
        print(VERSION)
        return 0
    lock = hold_instance_lock(LOCK_PORT)
    if lock is None:
        print("OmniChat Bridge is already running.")
        return 1
    interactive = is_interactive()
    prompter = TerminalPrompter() if interactive else PlainLog()
    try:
        return asyncio.run(run_bridge(prompter, interactive, os.environ, settings_dir()))
    except KeyboardInterrupt:
        print("\nOmniChat Bridge stopped.")
        return 0
    finally:
        lock.close()
