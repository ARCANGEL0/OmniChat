"""What the Bridge shows: friendly screens in a terminal, plain log lines anywhere else (systemd, Docker).
Neither ever shows a message, a contact, a pairing secret or a token."""

from __future__ import annotations

import sys
from datetime import datetime
from typing import Protocol, TextIO

import questionary
import segno
from rich.console import Console, Group
from rich.live import Live
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from .protocol import PairingCodeError, read_pairing_code

TONES = {"info": ("", ""), "ok": ("✓ ", "green"), "warn": ("! ", "yellow"), "error": ("✗ ", "red")}


class NoTerminal(Exception):
    """Raised when the Bridge needs an answer but nobody is at a terminal to give one."""


class Prompter(Protocol):
    async def choose(self, question: str, choices: list[tuple[str, str, str]]) -> str: ...
    async def ask_code(self, question: str) -> bytes: ...
    async def ask_token(self, question: str) -> str: ...
    def show_qr(self, text: str) -> None: ...
    def say(self, text: str, tone: str = "info") -> None: ...


def is_interactive() -> bool:
    return sys.stdin.isatty() and sys.stdout.isatty()


class TerminalPrompter:
    def __init__(self, console: Console | None = None):
        self.console = console or Console(highlight=False)

    async def choose(self, question: str, choices: list[tuple[str, str, str]]) -> str:
        """choices are (key, label, hint); returns the chosen key."""
        options = [questionary.Choice(label, value=key, description=hint or None) for key, label, hint in choices]
        return self._answered(await questionary.select(question, choices=options, instruction=" ").ask_async())

    async def ask_code(self, question: str) -> bytes:
        def check(text: str):
            try:
                read_pairing_code(text)
                return True
            except PairingCodeError as error:
                return str(error)

        return read_pairing_code(self._answered(await questionary.text(question, validate=check).ask_async()))

    async def ask_token(self, question: str) -> str:
        return self._answered(await questionary.password(question, validate=lambda text: bool(text.strip()) or "Paste the token").ask_async()).strip()

    def show_qr(self, text: str) -> None:
        # Dark modules drawn black on white in half blocks: the right way round on any terminal
        # theme, and small enough for an 80x24 window.
        matrix = [list(row) for row in segno.make(text, error="m").matrix_iter(scale=1, border=2)]
        if len(matrix) % 2:
            matrix.append([0] * len(matrix[0]))
        lines = []
        for top, bottom in zip(matrix[::2], matrix[1::2]):
            line = Text(style="black on bright_white")
            for upper, lower in zip(top, bottom):
                line.append("█" if upper and lower else "▀" if upper else "▄" if lower else " ")
            lines.append(line)
        self.console.print(Group(*lines))

    def say(self, text: str, tone: str = "info") -> None:
        mark, colour = TONES.get(tone, TONES["info"])
        line = Text(mark, style=colour)
        line.append(text)
        self.console.print(line)

    @staticmethod
    def _answered(answer):
        # questionary returns None when the user presses Ctrl+C at a question.
        if answer is None:
            raise KeyboardInterrupt
        return answer


class PlainLog:
    """Timestamped lines for when no one is at a terminal. It can't ask anything."""

    def __init__(self, out: TextIO | None = None):
        self.out = out or sys.stdout

    def say(self, text: str, tone: str = "info") -> None:
        print(f"{datetime.now():%Y-%m-%d %H:%M:%S} {text}", file=self.out, flush=True)

    async def choose(self, question, choices):
        raise NoTerminal(question)

    async def ask_code(self, question):
        raise NoTerminal(question)

    async def ask_token(self, question):
        raise NoTerminal(question)

    def show_qr(self, text):
        raise NoTerminal("QR code")


BEEPER_LINES = {
    "ok": ("✓ signed in", "green"),
    "signed-out": ("! signed out: press Enter, then Sign in to Beeper again", "yellow"),
    "unreachable": ("✗ not answering: is Beeper running, with connections allowed?", "red"),
}
RELAY_LINES = {
    "online": ("✓ connected", "green"),
    "connecting": ("… connecting", "yellow"),
    "offline": ("… reconnecting", "yellow"),
    "paused": ("! paused for maintenance, it comes back by itself", "yellow"),
    "unauthorized": ("✗ this pairing was refused: press Enter, then Pair a new phone", "red"),
}


def relay_line(link_state: str, problem: str | None = None) -> Text:
    words, colour = RELAY_LINES.get(link_state, ("…", "yellow"))
    if link_state == "offline" and problem:
        words = f"{words} ({problem})"
    return Text(words, style=colour)


class StatusPanel:
    """A small panel kept up to date in place while the Bridge runs."""

    def __init__(self, console: Console | None = None):
        self.console = console or Console(highlight=False)
        self.live = Live(self._render("connecting", None, 0), console=self.console, refresh_per_second=4, transient=True)
        self.live.start()

    def update(self, link_state: str, beeper_status: str | None, phones: int, problem: str | None = None) -> None:
        self.live.update(self._render(link_state, beeper_status, phones, problem))

    def stop(self) -> None:
        self.live.stop()

    @staticmethod
    def _render(link_state: str, beeper_status: str | None, phones: int, problem: str | None = None) -> Panel:
        table = Table.grid(padding=(0, 2))
        beeper = BEEPER_LINES.get(beeper_status or "", ("… checking", "yellow"))
        table.add_row(Text("Beeper", style="bold"), Text(*beeper))
        table.add_row(Text("Relay", style="bold"), relay_line(link_state, problem))
        table.add_row(Text("Phones", style="bold"), Text(f"{phones} connected" if phones else "none connected yet"))
        hint = Text("Press Enter for options · Ctrl+C to quit", style="dim")
        return Panel(Group(table, Text(), hint), title="OmniChat Bridge", title_align="left", expand=False)
