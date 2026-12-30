from __future__ import annotations

import unittest

from omnichat_bridge.beeper import Beeper, BeeperUnreachable, keep_headers
from tests.fakes import FakeBeeper, wait_for


class BeeperTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.fake = await FakeBeeper.start("token")
        self.beeper = Beeper(self.fake.url, lambda: "token", events_url=self.fake.events_url)

    async def asyncTearDown(self):
        await self.fake.stop()

    async def test_status_ok(self):
        self.assertEqual(await self.beeper.status(), "ok")

    async def test_status_signed_out(self):
        self.assertEqual(await Beeper(self.fake.url, lambda: "wrong").status(), "signed-out")
        self.assertEqual(await Beeper(self.fake.url, lambda: None).status(), "signed-out")

    async def test_status_unreachable(self):
        self.assertEqual(await Beeper("http://127.0.0.1:9", lambda: "token").status(), "unreachable")
        self.fake.running = False
        self.assertEqual(await self.beeper.status(), "unreachable")

    async def test_token_with_stray_whitespace_still_works(self):
        self.assertEqual(await Beeper(self.fake.url, lambda: "token\r\n").status(), "ok")

    async def test_beeper_quitting_mid_answer_counts_as_unreachable(self):
        with self.assertRaises(BeeperUnreachable):
            await self.beeper.call("GET", "/v1/broken")

    async def test_call_forwards_body_and_token(self):
        response = await self.beeper.call("POST", "/v1/chats/c1/messages", {"Content-Type": "application/json"}, b'{"text":"hi"}')
        self.assertEqual(response.status, 200)
        self.assertEqual(self.fake.requests[-1], {"method": "POST", "path": "/v1/chats/c1/messages", "auth": "Bearer token", "body": '{"text":"hi"}'})

    async def test_call_passes_errors_through_as_responses(self):
        response = await Beeper(self.fake.url, lambda: "wrong").call("GET", "/v1/accounts")
        self.assertEqual(response.status, 401)

    async def test_call_raises_when_beeper_is_not_running(self):
        with self.assertRaises(BeeperUnreachable):
            await Beeper("http://127.0.0.1:9", lambda: "token").call("GET", "/v1/info")

    async def test_keeps_only_headers_the_phone_needs(self):
        response = await self.beeper.call("GET", "/v1/accounts")
        self.assertEqual(response.headers, {"content-type": "application/json"})
        self.assertEqual(keep_headers({"Retry-After": "3", "Set-Cookie": "x"}), {"retry-after": "3"})

    async def test_live_events_and_their_loss(self):
        events, live = [], []
        stop = self.beeper.events(events.append, live.append)
        try:
            await wait_for(lambda: live == [True])
            await self.fake.emit({"type": "typing", "chatID": "c1"})
            await self.fake.emit({"type": "message.upserted", "chatID": "c1"})
            await wait_for(lambda: events)
            self.assertEqual(len(events), 1)
            self.assertIn("message.upserted", events[0])
            await self.fake.drop_events()
            await wait_for(lambda: live[-1] is False)
        finally:
            stop()


if __name__ == "__main__":
    unittest.main()
