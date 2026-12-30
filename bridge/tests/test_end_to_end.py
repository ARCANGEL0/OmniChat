"""The Python Bridge, the real relay and the phone's own TypeScript code, talking for real."""

from __future__ import annotations

import asyncio
import os
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from omnichat_bridge.beeper import Beeper
from omnichat_bridge.link import RelayLink
from omnichat_bridge.protocol import create_pairing_secret, pairing_code, room_keys, typed_code
from tests.fakes import FakeBeeper, wait_for

ROOT = Path(__file__).resolve().parents[2]


@unittest.skipUnless(shutil.which("bun"), "needs Bun for the relay and the TypeScript phone")
class EndToEndTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        env = {**os.environ, "RELAY_PORT": "0", "RELAY_STATS_PORT": "0", "RELAY_HOST": "127.0.0.1", "RELAY_DATA": tempfile.mkdtemp()}
        self.relay = await asyncio.create_subprocess_exec(
            "bun", "src/main.ts", cwd=ROOT / "relay", env=env, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        line = (await asyncio.wait_for(self.relay.stdout.readline(), 30)).decode()
        self.origin = re.search(r"listening on (http://[^\s,]+)", line).group(1).rstrip("/")
        self.beeper = await FakeBeeper.start("token")
        self.links = []

    async def asyncTearDown(self):
        for link, task in self.links:
            link.stop()
            await asyncio.wait_for(task, 5)
        self.relay.terminate()
        await self.relay.wait()
        await self.beeper.stop()

    async def bridge(self, secret: bytes) -> RelayLink:
        beeper = Beeper(self.beeper.url, lambda: "token", events_url=self.beeper.events_url)
        link = RelayLink(self.origin, room_keys(secret), beeper, retry_delay=0.1)
        self.links.append((link, asyncio.ensure_future(link.run())))
        await wait_for(lambda: link.state == "online", 15)
        return link

    async def phone(self, code: str, *args: str, timeout: float = 30) -> tuple[int, str]:
        process = await asyncio.create_subprocess_exec(
            "bun", "scripts/phone.ts", code, *args, cwd=ROOT, env={**os.environ, "RELAY_ORIGIN": self.origin},
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        output, _ = await asyncio.wait_for(process.communicate(), timeout)
        return process.returncode, output.decode()

    async def test_code_pairing_end_to_end(self):
        secret = create_pairing_secret()[:15]
        await self.bridge(secret)
        code, output = await self.phone(typed_code(secret), "/v1/accounts")
        self.assertEqual(code, 0, output)
        self.assertIn("GET /v1/accounts → 200", output)
        self.assertIn("WhatsApp", output)

    async def test_qr_pairing_end_to_end(self):
        secret = create_pairing_secret()
        await self.bridge(secret)
        code, output = await self.phone(pairing_code(secret), "/v1/accounts")
        self.assertEqual(code, 0, output)
        self.assertIn("GET /v1/accounts → 200", output)

    async def test_large_body_and_live_event(self):
        secret = create_pairing_secret()
        await self.bridge(secret)
        phone = asyncio.ensure_future(self.phone(pairing_code(secret), "/v1/big", "--subscribe"))
        await wait_for(lambda: self.beeper._sockets or phone.done(), 30)
        await self.beeper.emit({"type": "message.upserted", "chatID": "c1"})
        code, output = await phone
        self.assertEqual(code, 0, output)
        self.assertIn("GET /v1/big → 200", output)
        self.assertIn("300000 bytes", output)
        self.assertIn("event: message.upserted", output)

    async def test_repair_cuts_off_old_phone(self):
        old, new = create_pairing_secret()[:15], create_pairing_secret()
        first = await self.bridge(old)
        first.stop()
        await self.bridge(new)
        code, output = await self.phone(typed_code(old), "/v1/accounts", "--timeout", "3")
        self.assertNotEqual(code, 0)
        self.assertIn("No answer from the Bridge", output)
        code, output = await self.phone(pairing_code(new), "/v1/accounts")
        self.assertEqual(code, 0, output)


if __name__ == "__main__":
    unittest.main()
