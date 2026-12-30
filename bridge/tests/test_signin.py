from __future__ import annotations

import threading
import unittest
import urllib.error
import urllib.request
from urllib.parse import parse_qs, urlsplit

from omnichat_bridge.signin import SignInError, sign_in
from tests.fakes import FakeBeeper


def browser(url: str) -> bool:
    """Follows the sign-in link like a browser would, after the user approves in Beeper."""
    def follow():
        try:
            with urllib.request.urlopen(url, timeout=5) as page:
                page.read()
        except urllib.error.HTTPError as refused:
            refused.close()

    threading.Thread(target=follow, daemon=True).start()
    return True


class SignInTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.beeper = await FakeBeeper.start("token")
        self.links = []

    async def asyncTearDown(self):
        await self.beeper.stop()

    async def test_signs_in_through_the_browser(self):
        token, client_id = await sign_in(self.beeper.url, open_browser=browser, on_link=self.links.append, timeout=5)
        self.assertEqual((token, client_id), ("token", "registered-client"))
        query = parse_qs(urlsplit(self.links[0]).query)
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertEqual(query["scope"], ["read write"])
        self.assertTrue(query["redirect_uri"][0].startswith("http://127.0.0.1:"))

    async def test_reuses_a_saved_client(self):
        token, client_id = await sign_in(self.beeper.url, "saved-client", open_browser=browser, on_link=self.links.append, timeout=5)
        self.assertEqual(client_id, "saved-client")
        self.assertEqual(parse_qs(urlsplit(self.links[0]).query)["client_id"], ["saved-client"])

    async def test_falls_back_without_registration(self):
        self.beeper.registration = False
        _, client_id = await sign_in(self.beeper.url, open_browser=browser, on_link=self.links.append, timeout=5)
        self.assertEqual(client_id, "omnichat-bridge")

    async def test_wrong_state_is_refused(self):
        self.beeper.state_override = "someone-elses-state"
        with self.assertRaises(SignInError):
            await sign_in(self.beeper.url, open_browser=browser, on_link=self.links.append, timeout=0.5)
        self.assertEqual(self.beeper.token_calls, 0)

    async def test_beeper_refusing_the_code_fails_clearly(self):
        self.beeper.accept_codes = False
        with self.assertRaises(SignInError) as caught:
            await sign_in(self.beeper.url, open_browser=browser, on_link=self.links.append, timeout=5)
        self.assertIn("sign-in", str(caught.exception).lower())

    async def test_times_out_cleanly(self):
        with self.assertRaises(SignInError) as caught:
            await sign_in(self.beeper.url, open_browser=lambda url: False, on_link=self.links.append, timeout=0.2)
        self.assertIn("in time", str(caught.exception))

    async def test_unreachable_beeper_says_what_to_check(self):
        with self.assertRaises(SignInError) as caught:
            await sign_in("http://127.0.0.1:9", open_browser=browser, on_link=self.links.append, timeout=1)
        self.assertIn("Allow connections", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
