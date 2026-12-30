from __future__ import annotations

import json
import unittest

from omnichat_bridge.beeper import Beeper
from omnichat_bridge.requests import handle_request
from tests.fakes import FakeBeeper


class RequestTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.fake = await FakeBeeper.start("token")
        self.beeper = Beeper(self.fake.url, lambda: "token")

    async def asyncTearDown(self):
        await self.fake.stop()

    async def test_calls_beeper_with_the_token_the_bridge_holds(self):
        response = await handle_request({"t": "req", "id": 1, "method": "GET", "path": "/v1/accounts?limit=5"}, self.beeper)
        self.assertEqual((response["t"], response["id"], response["status"]), ("res", 1, 200))
        self.assertEqual(json.loads(response["body"])[0]["network"], "WhatsApp")
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/accounts?limit=5")
        self.assertEqual(self.fake.requests[-1]["auth"], "Bearer token")

    async def test_ignores_any_authorization_the_phone_sends(self):
        await handle_request({"t": "req", "id": 2, "method": "GET", "path": "/v1/info", "headers": {"Authorization": "Bearer someone-else"}}, self.beeper)
        self.assertEqual(self.fake.requests[-1]["auth"], "Bearer token")

    async def test_only_allows_beeper_api_paths(self):
        for path in ("/oauth/token", "/v0/mcp", "/v1/../oauth/token", "http://evil.test/v1/info", "/v1/ws", "/v1/ws?x=1", "/v1/info\n", "/v1/a b"):
            response = await handle_request({"t": "req", "id": 3, "method": "GET", "path": path}, self.beeper)
            self.assertEqual(response["status"], 403, path)

    async def test_passes_the_request_body_through(self):
        body = b'{"text":"hello"}'
        await handle_request({"t": "req", "id": 4, "method": "POST", "path": "/v1/chats/c1/messages", "headers": {"Content-Type": "application/json"}, "body": body}, self.beeper)
        self.assertEqual((self.fake.requests[-1]["method"], self.fake.requests[-1]["body"]), ("POST", '{"text":"hello"}'))

    async def test_reports_when_beeper_is_not_running(self):
        response = await handle_request({"t": "req", "id": 5, "method": "GET", "path": "/v1/info"}, Beeper("http://127.0.0.1:9", lambda: "token"))
        self.assertEqual(response["status"], 503)
        self.assertEqual(response["headers"]["x-omnichat-error"], "beeper-unreachable")

    async def test_fetches_a_custom_endpoint_for_the_phone(self):
        seen = []

        async def fetch(url, method, headers, body):
            seen.append((url, method, headers))
            return 200, {"content-type": "application/json"}, b'{"text":"transcribed"}'

        message = {"t": "fetch", "id": 6, "method": "POST", "url": "http://localhost:11434/v1/chat/completions", "headers": {"Authorization": "Bearer user-key"}}
        response = await handle_request(message, self.beeper, fetch=fetch)
        self.assertEqual((response["id"], response["status"], response["headers"]), (6, 200, {"content-type": "application/json"}))
        self.assertEqual(seen[0][2]["Authorization"], "Bearer user-key")

    async def test_reaches_a_local_server_configured_without_a_scheme(self):
        seen = []

        async def fetch(url, method, headers, body):
            seen.append(url)
            return 200, {}, b'{"data":[]}'

        await handle_request({"t": "fetch", "id": 8, "method": "GET", "url": "localhost:11434/v1/models"}, self.beeper, fetch=fetch)
        self.assertEqual(seen, ["http://localhost:11434/v1/models"])

    async def test_refuses_custom_endpoints_that_are_not_http(self):
        response = await handle_request({"t": "fetch", "id": 7, "method": "GET", "url": "file:///etc/passwd"}, self.beeper)
        self.assertEqual(response["status"], 403)

    async def test_unreachable_custom_endpoint(self):
        async def fetch(url, method, headers, body):
            raise OSError("connection refused")

        response = await handle_request({"t": "fetch", "id": 9, "method": "GET", "url": "http://127.0.0.1:9/v1/models"}, self.beeper, fetch=fetch)
        self.assertEqual(response["status"], 502)
        self.assertEqual(response["headers"]["x-omnichat-error"], "endpoint-unreachable")

    async def test_refuses_headers_with_line_breaks(self):
        message = {"t": "req", "id": 11, "method": "GET", "path": "/v1/info", "headers": {"X-Note": "a\r\nInjected: 1"}}
        response = await handle_request(message, self.beeper)
        self.assertEqual(response["status"], 403)

    async def test_refuses_unknown_methods(self):
        response = await handle_request({"t": "req", "id": 10, "method": "TRACE", "path": "/v1/info"}, self.beeper)
        self.assertEqual(response["status"], 403)


if __name__ == "__main__":
    unittest.main()
