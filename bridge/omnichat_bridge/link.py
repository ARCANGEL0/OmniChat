"""The Bridge's end of its relay room, as host. Every phone that joins gets its own encrypted session.
A port of the first Bridge's link.ts."""

from __future__ import annotations

import asyncio
import json
import random
import socket
import ssl
from dataclasses import dataclass
from typing import Callable

from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

from .beeper import Beeper
from .protocol import RelayMessageError, RoomKeys, decode_message, encode_message, parse_control, read_envelope, room_url, write_envelope
from .requests import handle_request
from .session import Session, SessionError
from .tls import tls_context

#: Seconds between checks on Beeper, so phones hear when it stops, starts or signs out.
STATUS_EVERY = 30
MAX_RETRY = 60


@dataclass
class Phone:
    session: Session
    stop_events: Callable[[], None] | None = None
    #: Beeper confirmed the live-event subscription for this phone.
    live: bool = False


def describe_error(error: BaseException) -> str:
    """Why the relay couldn't be reached, in words for the screen. Never includes the room's address."""
    if isinstance(error, ssl.SSLCertVerificationError):
        return "its certificate couldn't be checked"
    if isinstance(error, socket.gaierror):
        return "its address couldn't be looked up"
    if isinstance(error, asyncio.TimeoutError):
        return "it didn't answer in time"
    if isinstance(error, InvalidStatus):
        return f"it answered {error.response.status_code}"
    if isinstance(error, ConnectionClosed):
        return "the connection dropped"
    if isinstance(error, OSError):
        return "no connection"
    return type(error).__name__


def socket_options(url: str) -> dict:
    options = {"ping_interval": 30, "open_timeout": 10, "close_timeout": 2, "max_size": None}
    if url.startswith("wss://"):
        options["ssl"] = tls_context()
    return options


class RelayLink:
    def __init__(self, origin: str, keys: RoomKeys, beeper: Beeper, retry_delay: float = 1.0, on_change: Callable[[], None] | None = None):
        self.origin = origin
        self.keys = keys
        self.beeper = beeper
        self.retry_delay = retry_delay
        self.on_change = on_change
        #: connecting, online, offline, unauthorized or paused
        self.state = "offline"
        self.beeper_status: str | None = None
        #: Handshakes completed since this link started, so a phone that came and went still counts.
        self.handshakes = 0
        #: Why the last attempt to reach the relay failed, for the screen; None once connected.
        self.last_error: str | None = None
        self.reached_relay = False
        self._connected: dict[int, Phone] = {}
        self._socket = None
        self._outbox: asyncio.Queue | None = None
        self._running = False
        self._wake = asyncio.Event()
        self._attempts = 0
        self._tasks: set = set()

    @property
    def phones(self) -> int:
        """Phones that finished the handshake."""
        return sum(1 for phone in self._connected.values() if phone.session.ready)

    async def run(self) -> None:
        """Stays connected, reconnecting with backoff, until stop() or the relay refuses the room."""
        self._running = True
        watcher = asyncio.ensure_future(self._watch_beeper())
        try:
            while self._running:
                await self._connect_once()
                if not self._running or self.state == "unauthorized":
                    break
                if self.state != "paused":
                    self._set_state("offline")
                # The exponent stops growing well past the cap, so days offline can't overflow it.
                delay = min(MAX_RETRY, self.retry_delay * 2 ** min(self._attempts, 16)) * random.uniform(0.8, 1.2)
                self._attempts += 1
                self._wake.clear()
                try:
                    await asyncio.wait_for(self._wake.wait(), delay)
                except asyncio.TimeoutError:
                    pass
        finally:
            watcher.cancel()
            for task in list(self._tasks):
                task.cancel()
            if self.state != "unauthorized":
                self._set_state("offline")

    def stop(self) -> None:
        self._running = False
        self._wake.set()
        self.reconnect()

    def reconnect(self) -> None:
        """Drops the connection and dials again, for example after the network changed."""
        if self._socket is not None:
            self._spawn(self._socket.close(4000, "Reconnecting"))

    async def _connect_once(self) -> None:
        self._set_state("connecting")
        self._outbox = asyncio.Queue()
        writer = None
        try:
            url = room_url(self.origin, self.keys.room_id, "host")
            async with connect(url, **socket_options(url)) as socket:
                self._socket = socket
                writer = asyncio.ensure_future(self._write(socket, self._outbox))
                try:
                    await socket.send(json.dumps({"type": "auth", "token": self.keys.auth_token}))
                except ConnectionClosed:
                    pass  # A paused relay closes at once; its reason is already waiting below.
                async for data in socket:
                    self._receive(data)
        except asyncio.CancelledError:
            raise
        except Exception as error:
            # Refused, dropped or unreachable: run() decides when to try again.
            self.last_error = describe_error(error)
        finally:
            if writer:
                writer.cancel()
            self._socket = None
            for phone in self._connected.values():
                self._stop_phone(phone)
            self._connected.clear()
            self._changed()

    @staticmethod
    async def _write(socket, outbox: asyncio.Queue) -> None:
        # One writer, so frames leave in the order they were sealed: the phone rejects any other order.
        while True:
            await socket.send(await outbox.get())

    def _receive(self, data) -> None:
        if isinstance(data, str):
            control = parse_control(data) or {}
            kind = control.get("type")
            if kind == "ready":
                self._attempts = 0
                self.last_error = None
                self.reached_relay = True
                self._set_state("online")
            elif kind == "left":
                phone = self._connected.pop(control["peer"], None)
                if phone:
                    self._stop_phone(phone)
                self._changed()
            elif kind == "error" and control["code"] == "paused":
                self._set_state("paused")
            elif kind == "error" and control["code"] == "unauthorized":
                self._set_state("unauthorized")
            return

        try:
            peer, frame = read_envelope(data)
        except ValueError:
            return
        phone = self._connected.setdefault(peer, Phone(Session(self.keys, "host")))
        try:
            opened = phone.session.open(frame)
        except SessionError:
            return  # A frame from an older session, or noise. Dropping it is all we can do.
        if opened.type == "hello":
            self.handshakes += 1
            self._stop_phone(phone)
            self._enqueue(write_envelope(peer, opened.reply))
            self._changed()
            self._spawn(self._send_status(peer, phone))
        elif opened.type == "data":
            try:
                message = decode_message(opened.body)
            except RelayMessageError:
                return
            self._spawn(self._handle(peer, phone, message))

    async def _handle(self, peer: int, phone: Phone, message: dict) -> None:
        kind = message["t"]
        if kind == "sub":
            if phone.stop_events is None:
                phone.stop_events = self.beeper.events(
                    lambda event: self._send(peer, {"t": "event", "body": event.encode()}),
                    lambda live: self._set_live(peer, phone, live),
                )
        elif kind == "unsub":
            self._stop_phone(phone)
        elif kind in ("req", "fetch"):
            self._send(peer, await handle_request(message, self.beeper))

    def _send(self, peer: int, message: dict) -> None:
        phone = self._connected.get(peer)
        if phone is None or not phone.session.ready:
            return
        for frame in phone.session.seal(encode_message(message)):
            self._enqueue(write_envelope(peer, frame))

    def _enqueue(self, data: bytes) -> None:
        if self._outbox is not None and self._socket is not None:
            self._outbox.put_nowait(data)

    async def _send_status(self, peer: int, phone: Phone) -> None:
        self.beeper_status = await self.beeper.status()
        self._send(peer, {"t": "status", "beeper": self.beeper_status, "live": phone.live})
        self._changed()

    def _set_live(self, peer: int, phone: Phone, live: bool) -> None:
        if phone.live == live:
            return
        phone.live = live
        self._send(peer, {"t": "status", "beeper": self.beeper_status or "ok", "live": live})

    async def _watch_beeper(self) -> None:
        """Tells connected phones, and the screen, when Beeper starts, stops or signs out."""
        while True:
            try:
                status = await self.beeper.status()
            except Exception:
                status = "unreachable"  # Never let one bad check end the watch.
            if status != self.beeper_status:
                self.beeper_status = status
                for peer, phone in list(self._connected.items()):
                    self._send(peer, {"t": "status", "beeper": status, "live": phone.live})
                self._changed()
            await asyncio.sleep(STATUS_EVERY)

    def _stop_phone(self, phone: Phone) -> None:
        if phone.stop_events:
            phone.stop_events()
            phone.stop_events = None
        phone.live = False

    def _spawn(self, coroutine) -> None:
        task = asyncio.ensure_future(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._finished)

    def _finished(self, task: asyncio.Task) -> None:
        self._tasks.discard(task)
        # Collect the error so asyncio doesn't print it later; it could quote a header.
        if not task.cancelled():
            task.exception()

    def _set_state(self, state: str) -> None:
        if self.state != state:
            self.state = state
            self._changed()

    def _changed(self) -> None:
        if self.on_change:
            self.on_change()
