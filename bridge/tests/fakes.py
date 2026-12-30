"""Stand-ins for Beeper and the relay, on real local sockets, for the Bridge's tests."""

from __future__ import annotations

import asyncio
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from websockets.asyncio.server import serve


async def wait_for(check, timeout: float = 5) -> None:
    deadline = time.monotonic() + timeout
    while not check():
        if time.monotonic() > deadline:
            raise AssertionError("timed out waiting")
        await asyncio.sleep(0.01)


class FakeBeeper:
    """Beeper Desktop's API on 127.0.0.1: accounts, info, a big body, an echo for everything else,
    and live events on a separate socket (Beeper(events_url=...) points there)."""

    def __init__(self, token: str = "token"):
        self.token = token
        self.requests: list[dict] = []
        #: False makes every call answer 503, like a Beeper that is starting or broken.
        self.running = True
        self._sockets: set = set()

    @classmethod
    async def start(cls, token: str = "token") -> FakeBeeper:
        fake = cls(token)
        fake._http = ThreadingHTTPServer(("127.0.0.1", 0), fake._handler())
        fake._http.daemon_threads = True
        threading.Thread(target=fake._http.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()
        fake._ws = await serve(fake._events, "127.0.0.1", 0)
        fake.events_url = f"ws://127.0.0.1:{fake._ws.sockets[0].getsockname()[1]}/v1/ws"
        return fake

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._http.server_address[1]}"

    async def emit(self, event: dict) -> None:
        for socket in list(self._sockets):
            await socket.send(json.dumps(event))

    async def drop_events(self) -> None:
        for socket in list(self._sockets):
            await socket.close()

    async def stop(self) -> None:
        self._http.shutdown()
        self._http.server_close()
        self._ws.close()
        await self._ws.wait_closed()

    def answer(self, method: str, path: str, auth: str | None, body: bytes) -> tuple[int, dict, bytes]:
        """What Beeper says to one request. Tasks that need more endpoints extend this."""
        if not self.running:
            return 503, {}, b""
        route = urlsplit(path).path
        if route == "/v1/info":
            return 200, {"Content-Type": "application/json"}, b'{"app":"Beeper"}'
        if auth != f"Bearer {self.token}":
            return 401, {}, b'{"error":"unauthorized"}'
        if route == "/v1/accounts":
            return 200, {"Content-Type": "application/json", "Set-Cookie": "s=1"}, b'[{"accountID":"wa","network":"WhatsApp"}]'
        if route == "/v1/big":
            return 200, {"Content-Type": "application/octet-stream"}, bytes(i % 251 for i in range(300_000))
        return 200, {"Content-Type": "application/json"}, json.dumps({"method": method, "path": path}).encode()

    def _handler(self):
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def handle_one(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length) if length else b""
                auth = self.headers.get("Authorization")
                fake.requests.append({"method": self.command, "path": self.path, "auth": auth, "body": body.decode(errors="replace")})
                status, headers, payload = fake.answer(self.command, self.path, auth, body)
                self.send_response(status)
                for name, value in headers.items():
                    self.send_header(name, value)
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_one

            def log_message(self, *args):
                pass

        return Handler

    async def _events(self, socket) -> None:
        if socket.request.headers.get("Authorization") != f"Bearer {self.token}":
            await socket.close(4001)
            return
        request = json.loads(await socket.recv())
        if request.get("type") != "subscriptions.set":
            return
        self._sockets.add(socket)
        try:
            await socket.send(json.dumps({"type": "subscriptions.updated", "requestID": request.get("requestID")}))
            await socket.wait_closed()
        finally:
            self._sockets.discard(socket)
