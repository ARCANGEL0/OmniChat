from __future__ import annotations

import asyncio
import json
import unittest
from unittest import mock

from omnichat_bridge import link as link_module
from omnichat_bridge.beeper import Beeper
from omnichat_bridge.link import RelayLink, describe_error
from omnichat_bridge.protocol import create_pairing_secret, room_keys
from tests.fakes import FakeBeeper, FakePhone, FakeRelay, wait_for

OK = {"t": "status", "beeper": "ok", "live": False}


class LinkTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.secret = create_pairing_secret()
        self.relay = await FakeRelay.start()
        self.beeper_server = await FakeBeeper.start("token")
        beeper = Beeper(self.beeper_server.url, lambda: "token", events_url=self.beeper_server.events_url)
        self.link = RelayLink(self.relay.origin, room_keys(self.secret), beeper, retry_delay=0.05)
        self.phones = []

    async def asyncTearDown(self):
        self.link.stop()
        if hasattr(self, "running"):
            await asyncio.wait_for(self.running, 5)
        for phone in self.phones:
            await phone.close()
        await self.relay.stop()
        await self.beeper_server.stop()

    def start(self):
        self.running = asyncio.ensure_future(self.link.run())

    async def phone(self) -> FakePhone:
        await wait_for(lambda: self.link.state == "online")
        phone = await FakePhone(self.relay.origin, self.secret).connect()
        self.phones.append(phone)
        return phone

    async def test_phone_handshakes_and_gets_status(self):
        self.start()
        phone = await self.phone()
        self.assertEqual(await phone.next(), OK)
        self.assertEqual(self.link.state, "online")
        self.assertEqual(self.link.phones, 1)

    async def test_answers_beeper_requests(self):
        self.start()
        phone = await self.phone()
        await phone.next()
        response = await phone.request("/v1/accounts")
        self.assertEqual(response["status"], 200)
        self.assertEqual(json.loads(response["body"])[0]["network"], "WhatsApp")

    async def test_large_answers_arrive_whole(self):
        self.start()
        phone = await self.phone()
        await phone.next()
        response = await phone.request("/v1/big")
        self.assertEqual(response["body"], bytes(i % 251 for i in range(300_000)))

    async def test_live_events_until_phone_leaves(self):
        self.start()
        phone = await self.phone()
        await phone.next()
        await phone.send({"t": "sub"})
        self.assertEqual(await phone.next(), {"t": "status", "beeper": "ok", "live": True})
        await self.beeper_server.emit({"type": "message.upserted", "chatID": "c1"})
        event = await phone.next()
        self.assertEqual(event["t"], "event")
        self.assertEqual(json.loads(event["body"])["chatID"], "c1")
        await phone.close()
        self.phones.remove(phone)
        await wait_for(lambda: self.link.phones == 0 and not self.beeper_server._sockets)

    async def test_tells_the_phone_when_live_events_stop(self):
        self.start()
        phone = await self.phone()
        await phone.next()
        await phone.send({"t": "sub"})
        await phone.next()
        await self.beeper_server.drop_events()
        self.assertEqual(await phone.next(), OK)

    async def test_unauthorized_stops(self):
        self.relay.register(room_keys(self.secret).room_id, "someone else's token")
        await asyncio.wait_for(self.link.run(), 5)
        self.assertEqual(self.link.state, "unauthorized")

    async def test_paused_then_back(self):
        self.start()
        await wait_for(lambda: self.link.state == "online")
        self.relay.paused = True
        await self.relay.drop_all()
        await wait_for(lambda: self.link.state == "paused")
        self.relay.paused = False
        await wait_for(lambda: self.link.state == "online")

    async def test_beeper_restart_reaches_phones(self):
        with mock.patch.object(link_module, "STATUS_EVERY", 0.05):
            self.start()
            phone = await self.phone()
            self.assertEqual(await phone.next(), OK)
            self.beeper_server.running = False
            self.assertEqual(await phone.next(), {"t": "status", "beeper": "unreachable", "live": False})
            self.beeper_server.running = True
            self.assertEqual(await phone.next(), OK)

    async def test_keeps_retrying_after_a_very_long_outage(self):
        # About 17 hours of failed attempts at the 60-second cap.
        await self.relay.stop()
        self.link._attempts = 1100
        self.link.retry_delay = 0.001
        with mock.patch.object(link_module, "MAX_RETRY", 0.01):
            self.start()
            await asyncio.sleep(0.3)
        self.assertFalse(self.running.done(), self.running.exception() if self.running.done() else None)
        self.relay = await FakeRelay.start()

    async def test_status_watch_survives_a_failing_check(self):
        class Flaky(Beeper):
            calls = 0

            async def status(self):
                Flaky.calls += 1
                if Flaky.calls == 1:
                    raise RuntimeError("Beeper hiccup")
                return "ok"

        self.link.beeper = Flaky(self.beeper_server.url, lambda: "token")
        with mock.patch.object(link_module, "STATUS_EVERY", 0.05):
            self.start()
            await wait_for(lambda: self.link.beeper_status == "ok")

    async def test_failed_background_work_is_not_printed(self):
        problems = []
        asyncio.get_running_loop().set_exception_handler(lambda loop, context: problems.append(context))

        async def fails():
            raise ValueError("Invalid header value b'Bearer secret'")

        self.link._spawn(fails())
        await asyncio.sleep(0.05)
        import gc
        gc.collect()
        await asyncio.sleep(0)
        self.assertEqual(problems, [])

    async def test_remembers_why_the_relay_cant_be_reached(self):
        await self.relay.stop()
        self.start()
        await wait_for(lambda: self.link.last_error == "no connection")
        self.relay = await FakeRelay.start()

    def test_describes_relay_errors_plainly(self):
        import socket
        import ssl
        self.assertEqual(describe_error(ConnectionRefusedError()), "no connection")
        self.assertEqual(describe_error(socket.gaierror()), "its address couldn't be looked up")
        self.assertEqual(describe_error(ssl.SSLCertVerificationError()), "its certificate couldn't be checked")
        self.assertEqual(describe_error(asyncio.TimeoutError()), "it didn't answer in time")

    async def test_reconnects_after_drop(self):
        self.start()
        phone = await self.phone()
        await phone.next()
        await self.relay.drop_all()
        await wait_for(lambda: self.link.state != "online")
        again = await self.phone()
        self.assertEqual(await again.next(), OK)


if __name__ == "__main__":
    unittest.main()
