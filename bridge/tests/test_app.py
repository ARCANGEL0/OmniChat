from __future__ import annotations

import asyncio
import contextlib
import io
import socket
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from omnichat_bridge import VERSION, app
from omnichat_bridge.app import Bridge, ensure_signed_in, hold_instance_lock, run_bridge
from omnichat_bridge.protocol import create_pairing_secret, from_base32, read_pairing_code, room_keys, to_base32, typed_code
from omnichat_bridge.settings import Settings, load_settings, save_settings
from omnichat_bridge.ui import PlainLog
from tests.fakes import FakeBeeper, FakePhone, FakeRelay, wait_for


class EndOfScript(Exception):
    pass


class FakePrompter:
    """Answers the Bridge's questions from a script and remembers what it was told."""

    def __init__(self, choices=(), codes=(), tokens=()):
        self.choices, self.codes, self.tokens = list(choices), list(codes), list(tokens)
        self.questions: list[str] = []
        self.said: list[tuple[str, str]] = []
        self.qr: list[str] = []

    def _next(self, answers: list):
        if not answers:
            raise EndOfScript
        return answers.pop(0)

    async def choose(self, question, choices):
        self.questions.append(question)
        return self._next(self.choices)

    async def ask_code(self, question):
        self.questions.append(question)
        return read_pairing_code(self._next(self.codes))

    async def ask_token(self, question):
        self.questions.append(question)
        return self._next(self.tokens)

    def show_qr(self, text):
        self.qr.append(text)

    def say(self, text, tone="info"):
        self.said.append((text, tone))

    def texts(self) -> list[str]:
        return [text for text, _ in self.said]


def code_secret() -> bytes:
    return create_pairing_secret()[:15]


class AppTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.relay = await FakeRelay.start()
        self.beeper = await FakeBeeper.start("secret-token-123")
        self.env = {"BEEPER_DESKTOP_BASE_URL": self.beeper.url, "BEEPER_ACCESS_TOKEN": "secret-token-123"}
        self.phones = []
        self.bridges = []

    async def asyncTearDown(self):
        for bridge in self.bridges:
            await bridge.stop()
        for phone in self.phones:
            await phone.close()
        await self.relay.stop()
        await self.beeper.stop()

    def bridge(self, prompter, settings=None) -> Bridge:
        bridge = Bridge(settings or Settings(), prompter, self.dir, self.env, self.relay.origin)
        self.bridges.append(bridge)
        return bridge

    async def phone(self, secret: bytes) -> FakePhone:
        phone = await FakePhone(self.relay.origin, secret).connect()
        self.phones.append(phone)
        return phone

    async def test_code_pairing_saves_and_connects(self):
        secret = code_secret()
        prompter = FakePrompter(codes=[typed_code(secret).lower()])
        bridge = self.bridge(prompter)
        pairing = asyncio.ensure_future(bridge.pair("code"))
        await wait_for(lambda: bridge.link is not None and bridge.link.state == "online")
        await self.phone(secret)
        await asyncio.wait_for(pairing, 5)
        self.assertIn("Paired. Your phone is connected.", prompter.texts())
        self.assertEqual(load_settings(self.dir).secret, to_base32(secret))

    async def test_a_phone_that_visits_briefly_still_pairs(self):
        secret = code_secret()
        prompter = FakePrompter(codes=[typed_code(secret)])
        bridge = self.bridge(prompter)
        pairing = asyncio.ensure_future(bridge.pair("code"))
        await wait_for(lambda: bridge.link is not None and bridge.link.state == "online")
        phone = await FakePhone(self.relay.origin, secret).connect()
        await phone.close()
        await asyncio.wait_for(pairing, 5)
        self.assertIn("Paired. Your phone is connected.", prompter.texts())

    async def test_code_pairing_warns_after_a_minute(self):
        first, second = code_secret(), code_secret()
        prompter = FakePrompter(codes=[typed_code(first), typed_code(second)])
        bridge = self.bridge(prompter)
        with mock.patch.object(app, "CODE_WAIT", 0.2):
            with self.assertRaises(EndOfScript):
                await bridge.pair("code")
        warning = "No phone showed up with that code yet. Check it and try again."
        self.assertEqual(prompter.texts().count(warning), 2)
        self.assertEqual(prompter.questions.count("Pairing code shown in OmniChat:"), 3)
        self.assertEqual(load_settings(self.dir).secret, to_base32(second))

    async def test_qr_pairing_makes_a_32_byte_secret(self):
        prompter = FakePrompter()
        bridge = self.bridge(prompter)
        pairing = asyncio.ensure_future(bridge.pair("qr"))
        await wait_for(lambda: prompter.qr and bridge.link is not None and bridge.link.state == "online")
        secret = read_pairing_code(prompter.qr[0])
        self.assertTrue(prompter.qr[0].startswith("omnichat-pair:v1:"))
        self.assertEqual(len(secret), 32)
        self.assertEqual(from_base32(load_settings(self.dir).secret), secret)
        self.assertIn("Open OmniChat on your phone, choose Scan QR code and point it here.", prompter.texts())
        await self.phone(secret)
        await asyncio.wait_for(pairing, 5)

    async def test_pairing_again_replaces_the_secret(self):
        old = code_secret()
        prompter = FakePrompter(codes=[typed_code(old)])
        bridge = self.bridge(prompter)
        pairing = asyncio.ensure_future(bridge.pair("code"))
        await wait_for(lambda: bridge.link is not None and bridge.link.state == "online")
        await self.phone(old)
        await asyncio.wait_for(pairing, 5)

        pairing = asyncio.ensure_future(bridge.pair("qr"))
        await wait_for(lambda: prompter.qr and bridge.link.state == "online")
        new = read_pairing_code(prompter.qr[0])
        self.assertNotEqual(load_settings(self.dir).secret, to_base32(old))
        self.assertEqual(bridge.link.keys.room_id, room_keys(new).room_id)
        await self.phone(new)
        await asyncio.wait_for(pairing, 5)

    async def test_stops_promptly_when_the_relay_never_answers(self):
        held = []

        async def black_hole(reader, writer):
            held.append(writer)
            await asyncio.sleep(3600)

        server = await asyncio.start_server(black_hole, "127.0.0.1", 0)

        async def close_black_hole():
            for writer in held:
                writer.close()
            server.close()

        self.addAsyncCleanup(close_black_hole)
        origin = f"http://127.0.0.1:{server.sockets[0].getsockname()[1]}"
        bridge = Bridge(Settings(secret=to_base32(create_pairing_secret())), FakePrompter(), self.dir, self.env, origin)
        bridge.start()
        await asyncio.sleep(0.2)
        started = asyncio.get_running_loop().time()
        with mock.patch.object(app, "STOP_WAIT", 0.3, create=True):
            await bridge.stop()
        self.assertLess(asyncio.get_running_loop().time() - started, 3)

    async def test_code_pairing_blames_the_relay_when_it_cant_be_reached(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            closed = f"http://127.0.0.1:{probe.getsockname()[1]}"
        prompter = FakePrompter(codes=[typed_code(code_secret())])
        bridge = Bridge(Settings(), prompter, self.dir, self.env, closed)
        self.bridges.append(bridge)
        with mock.patch.object(app, "CODE_WAIT", 0.3):
            pairing = asyncio.ensure_future(bridge.pair("code"))
            # Windows takes a couple of seconds to refuse a connection, so the first notice may not know why yet.
            await wait_for(lambda: any(text.startswith("Can't reach the OmniChat relay (no connection)") for text in prompter.texts()), 15)
            pairing.cancel()
        self.assertNotIn("No phone showed up with that code yet. Check it and try again.", prompter.texts())
        self.assertEqual(prompter.questions.count("Pairing code shown in OmniChat:"), 1)

    async def test_plain_log_says_why_the_relay_is_unreachable(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            closed = f"http://127.0.0.1:{probe.getsockname()[1]}"
        out = io.StringIO()
        bridge = Bridge(Settings(secret=to_base32(create_pairing_secret())), PlainLog(out), self.dir, self.env, closed)
        self.bridges.append(bridge)
        app.log_changes(bridge)
        bridge.start()
        await wait_for(lambda: "Relay: reconnecting (no connection)" in out.getvalue())

    async def test_env_token_skips_sign_in(self):
        prompter = FakePrompter()
        settings = await ensure_signed_in(Settings(), prompter, self.env, self.dir)
        self.assertEqual(settings, Settings())
        self.assertEqual(prompter.questions, [])

    async def test_signs_in_with_a_pasted_token(self):
        prompter = FakePrompter(choices=["token", "token"], tokens=["wrong", "secret-token-123"])
        env = {"BEEPER_DESKTOP_BASE_URL": self.beeper.url}
        settings = await ensure_signed_in(Settings(), prompter, env, self.dir)
        self.assertEqual(settings.beeper_token, "secret-token-123")
        self.assertEqual(load_settings(self.dir).beeper_token, "secret-token-123")
        self.assertIn("Beeper didn't accept that token.", prompter.texts())

    async def test_plain_log_needs_one_run_in_a_terminal(self):
        out = io.StringIO()
        code = await run_bridge(PlainLog(out), False, {"BEEPER_DESKTOP_BASE_URL": self.beeper.url}, self.dir, self.relay.origin)
        self.assertEqual(code, 1)
        self.assertIn("Run python server.py in a terminal once to sign in and pair.", out.getvalue())

    async def test_plain_log_never_shows_tokens_or_messages(self):
        secret = create_pairing_secret()
        save_settings(Settings(secret=to_base32(secret), beeper_token="secret-token-123"), self.dir)
        out = io.StringIO()
        running = asyncio.ensure_future(run_bridge(PlainLog(out), False, {"BEEPER_DESKTOP_BASE_URL": self.beeper.url}, self.dir, self.relay.origin))
        try:
            await wait_for(lambda: "Relay: connected" in out.getvalue())
            phone = await self.phone(secret)
            response = await phone.request("/v1/accounts")
            self.assertIn(b"WhatsApp", response["body"])
            await wait_for(lambda: "Phones connected: 1" in out.getvalue())
        finally:
            running.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await running
        log = out.getvalue()
        self.assertNotIn("secret-token-123", log)
        self.assertNotIn("WhatsApp", log)
        self.assertNotIn(to_base32(secret), log)


class PanelTests(unittest.TestCase):
    def test_relay_line_gives_the_reason(self):
        from omnichat_bridge.ui import relay_line
        self.assertIn("no connection", relay_line("offline", "no connection").plain)
        self.assertEqual(relay_line("online", None).plain, "✓ connected")


class EntryTests(unittest.TestCase):
    def free_port(self) -> int:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            return probe.getsockname()[1]

    def test_second_copy_exits(self):
        port = self.free_port()
        lock = hold_instance_lock(port)
        self.assertIsNotNone(lock)
        try:
            self.assertIsNone(hold_instance_lock(port))
            out = io.StringIO()
            with mock.patch.object(app, "LOCK_PORT", port), contextlib.redirect_stdout(out):
                self.assertEqual(app.main([]), 1)
            self.assertIn("already running", out.getvalue())
        finally:
            lock.close()

    def test_version(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(app.main(["--version"]), 0)
        self.assertEqual(out.getvalue().strip(), VERSION)


if __name__ == "__main__":
    unittest.main()
