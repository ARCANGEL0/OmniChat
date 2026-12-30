"""Stand-ins for Beeper and the relay, on real local sockets, for the Bridge's tests."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

from omnichat_bridge.protocol import decode_message, encode_message, parse_control, read_envelope, room_keys, room_url, write_envelope
from omnichat_bridge.session import Session, SessionError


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
        #: OAuth knobs for the sign-in tests.
        self.registration = True
        self.accept_codes = True
        self.state_override: str | None = None
        self.token_calls = 0
        self._challenge: str | None = None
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
        if route.startswith("/oauth") or route.startswith("/.well-known"):
            return self.oauth(route, parse_qs(urlsplit(path).query), body)
        if route == "/v1/info":
            return 200, {"Content-Type": "application/json"}, b'{"app":"Beeper"}'
        if auth != f"Bearer {self.token}":
            return 401, {}, b'{"error":"unauthorized"}'
        if route == "/v1/accounts":
            return 200, {"Content-Type": "application/json", "Set-Cookie": "s=1"}, b'[{"accountID":"wa","network":"WhatsApp"}]'
        if route == "/v1/broken":
            # Promises more than it sends, like a Beeper that quits halfway through an answer.
            return 200, {"Content-Type": "application/json", "Content-Length": "100"}, b'{"accounts":'
        if route == "/v1/big":
            return 200, {"Content-Type": "application/octet-stream"}, bytes(i % 251 for i in range(300_000))
        return 200, {"Content-Type": "application/json"}, json.dumps({"method": method, "path": path}).encode()

    def oauth(self, route: str, query: dict, body: bytes) -> tuple[int, dict, bytes]:
        if route == "/.well-known/oauth-authorization-server":
            endpoints = {"authorization_endpoint": f"{self.url}/oauth/authorize", "token_endpoint": f"{self.url}/oauth/token"}
            if self.registration:
                endpoints["registration_endpoint"] = f"{self.url}/oauth/register"
            return 200, {"Content-Type": "application/json"}, json.dumps(endpoints).encode()
        if route == "/oauth/register" and self.registration:
            return 201, {"Content-Type": "application/json"}, b'{"client_id":"registered-client"}'
        if route == "/oauth/authorize":
            # The user approves in Beeper; Beeper sends the browser back with a code.
            self._challenge = query["code_challenge"][0]
            state = self.state_override or query["state"][0]
            return 302, {"Location": f"{query['redirect_uri'][0]}?code=good-code&state={state}"}, b""
        if route == "/oauth/token":
            self.token_calls += 1
            form = parse_qs(body.decode())
            verifier = form.get("code_verifier", [""])[0]
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
            if not self.accept_codes or form.get("code") != ["good-code"] or challenge != self._challenge:
                return 400, {"Content-Type": "application/json"}, b'{"error":"invalid_grant"}'
            return 200, {"Content-Type": "application/json"}, json.dumps({"access_token": self.token}).encode()
        return 404, {}, b""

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
                if "Content-Length" not in headers:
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


class FakeRelay:
    """The relay's rules in miniature: only a computer creates a room, the first token wins, peers
    hear when others join or leave, binary frames are routed by peer id, and it can be paused."""

    def __init__(self):
        self.rooms: dict[str, dict] = {}
        self.paused = False
        self._sockets: set = set()

    @classmethod
    async def start(cls) -> FakeRelay:
        relay = cls()
        relay._server = await serve(relay._serve, "127.0.0.1", 0)
        return relay

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self._server.sockets[0].getsockname()[1]}"

    def register(self, room_id: str, token: str) -> None:
        """A room some other computer already made."""
        self.rooms[room_id] = self._room(token)

    async def drop_all(self) -> None:
        for socket in list(self._sockets):
            await socket.close()

    async def stop(self) -> None:
        self._server.close()
        await self._server.wait_closed()

    @staticmethod
    def _room(token: str) -> dict:
        return {"token_hash": hashlib.sha256(token.encode()).hexdigest(), "host": None, "phones": {}, "next_id": 1}

    async def _serve(self, socket) -> None:
        parts = urlsplit(socket.request.path)
        room_id, role = parts.path.rsplit("/", 1)[-1], parts.query.replace("role=", "")
        if self.paused:
            await socket.send(json.dumps({"type": "error", "code": "paused"}))
            await socket.close()
            return
        auth = parse_control(await socket.recv())
        token_hash = hashlib.sha256(auth["token"].encode()).hexdigest() if auth else ""
        room = self.rooms.get(room_id)
        if room is None and role == "host":
            room = self.rooms[room_id] = self._room(auth["token"])
        if room is None or room["token_hash"] != token_hash:
            await socket.send(json.dumps({"type": "error", "code": "unauthorized"}))
            await socket.close()
            return

        peer_id = room["next_id"]
        room["next_id"] += 1
        if role == "host" and room["host"]:
            await room["host"][1].close()
        others = list(room["phones"].items()) if role == "host" else ([room["host"]] if room["host"] else [])
        if role == "host":
            room["host"] = (peer_id, socket)
        else:
            room["phones"][peer_id] = socket
        self._sockets.add(socket)
        other_role = "phone" if role == "host" else "host"
        await socket.send(json.dumps({"type": "ready", "you": peer_id, "peers": [{"id": i, "role": other_role} for i, _ in others]}))
        for _, other in others:
            await other.send(json.dumps({"type": "joined", "peer": {"id": peer_id, "role": role}}))
        try:
            async for data in socket:
                if isinstance(data, str):
                    continue
                peer, frame = read_envelope(data)
                target = room["host"][1] if role == "phone" and room["host"] else room["phones"].get(peer) if role == "host" else None
                if target:
                    await target.send(write_envelope(peer_id, frame))
        except Exception:
            pass
        finally:
            self._sockets.discard(socket)
            if role == "host" and room["host"] and room["host"][1] is socket:
                room["host"] = None
            room["phones"].pop(peer_id, None)
            for other in ([room["host"][1]] if room["host"] else []) + list(room["phones"].values()):
                try:
                    await other.send(json.dumps({"type": "left", "peer": peer_id}))
                except Exception:
                    pass


class FakePhone:
    """OmniChat's side of a room, built on the Python session (phone role)."""

    def __init__(self, origin: str, secret: bytes):
        self.origin = origin
        self.keys = room_keys(secret)
        self.session = Session(self.keys, "phone")
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.ready = asyncio.Event()
        self.error: str | None = None
        self._next_id = 1

    async def connect(self, timeout: float = 5) -> FakePhone:
        self.socket = await connect(room_url(self.origin, self.keys.room_id, "phone"))
        await self.socket.send(json.dumps({"type": "auth", "token": self.keys.auth_token}))
        self._reader = asyncio.ensure_future(self._read())
        await asyncio.wait_for(self.ready.wait(), timeout)
        return self

    async def next(self, timeout: float = 5) -> dict:
        return await asyncio.wait_for(self.inbox.get(), timeout)

    async def send(self, message: dict) -> None:
        for frame in self.session.seal(encode_message(message)):
            await self.socket.send(write_envelope(0, frame))

    async def request(self, path: str, method: str = "GET") -> dict:
        request_id = self._next_id
        self._next_id += 1
        await self.send({"t": "req", "id": request_id, "method": method, "path": path})
        while True:
            message = await self.next()
            if message["t"] == "res" and message["id"] == request_id:
                return message

    async def close(self) -> None:
        await self.socket.close()
        self._reader.cancel()

    async def _read(self) -> None:
        async for data in self.socket:
            if isinstance(data, str):
                control = parse_control(data) or {}
                host_here = (control.get("type") == "ready" and any(p["role"] == "host" for p in control["peers"])) or (
                    control.get("type") == "joined" and control["peer"]["role"] == "host")
                if host_here:
                    await self.socket.send(write_envelope(0, self.session.start()))
                if control.get("type") == "error":
                    self.error = control["code"]
                continue
            try:
                opened = self.session.open(read_envelope(data)[1])
            except SessionError:
                continue
            if opened.type == "ready":
                self.ready.set()
            elif opened.type == "data":
                await self.inbox.put(decode_message(opened.body))
