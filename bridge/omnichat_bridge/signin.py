"""Signing in to Beeper from the terminal: OAuth with PKCE, the way the first Bridge did it from its page.

Beeper accepts any http://127.0.0.1 redirect, so the Bridge needs no client secret and no hosted page:
it listens on a random local port just long enough to receive the one answer."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import secrets
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable, Mapping
from urllib.parse import parse_qs, urlencode, urlsplit

#: Used when Beeper doesn't offer client registration.
FALLBACK_CLIENT_ID = "omnichat-bridge"
_LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))
SIGNED_IN_PAGE = b"<!doctype html><meta charset=utf-8><title>OmniChat Bridge</title><p style='font:16px system-ui;margin:3em'>Signed in to Beeper. You can close this tab and go back to the terminal."


class SignInError(Exception):
    pass


@dataclass
class SignIn:
    url: str
    #: Echoed back to the callback; anything else is someone else's redirect.
    state: str
    client_id: str
    verifier: str
    redirect_uri: str
    token_endpoint: str


def has_desktop(platform: str = sys.platform, env: Mapping[str, str] = os.environ) -> bool:
    """On a headless Linux box webbrowser would start a text browser inside the Bridge's own terminal."""
    if platform.startswith("linux") or "bsd" in platform:
        return bool(env.get("DISPLAY") or env.get("WAYLAND_DISPLAY"))
    return True


def open_on_desktop(url: str) -> bool:
    return has_desktop() and webbrowser.open(url)


async def sign_in(beeper_url: str, client_id: str | None = None, open_browser: Callable[[str], bool] = open_on_desktop,
                  on_link: Callable[[str], None] = print, timeout: float = 300) -> tuple[str, str]:
    """Returns (token, client_id) once the user approves OmniChat Bridge in Beeper."""
    loop = asyncio.get_running_loop()
    answer: asyncio.Future = loop.create_future()
    # Threaded, with timeouts: browsers open spare connections that never send a request.
    server = ThreadingHTTPServer(("127.0.0.1", 0), _callback_handler(loop, answer))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
    try:
        redirect_uri = f"http://127.0.0.1:{server.server_address[1]}/callback"
        try:
            started = await asyncio.to_thread(start_sign_in, beeper_url, redirect_uri, client_id)
        except (OSError, ValueError, KeyError):
            raise SignInError(f"Couldn't reach Beeper at {beeper_url}. Check that Beeper is running and that "
                              "Settings → Integrations → Allow connections is on.") from None
        server.expected_state = started.state
        on_link(started.url)
        try:
            # In a thread: some browsers take a while to start, and the event loop must keep running.
            await asyncio.to_thread(open_browser, started.url)
        except Exception:
            pass  # No browser here; the link was shown, it can be opened anywhere on this computer.
        try:
            code = await asyncio.wait_for(answer, timeout)
        except asyncio.TimeoutError:
            raise SignInError("The sign-in wasn't finished in time. Try again.") from None
    finally:
        server.shutdown()
        server.server_close()
    token = await asyncio.to_thread(finish_sign_in, started, code)
    return token, started.client_id


def start_sign_in(beeper_url: str, redirect_uri: str, client_id: str | None = None) -> SignIn:
    metadata = _fetch_json(f"{beeper_url}/.well-known/oauth-authorization-server", 5)
    client = client_id or _register(metadata, redirect_uri) or FALLBACK_CLIENT_ID
    verifier = _random_text(32)
    state = _random_text(16)
    query = urlencode({
        "client_id": client,
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "scope": "read write",
        "state": state,
        "code_challenge": _base64url(hashlib.sha256(verifier.encode()).digest()),
        "code_challenge_method": "S256",
    })
    return SignIn(f"{metadata['authorization_endpoint']}?{query}", state, client, verifier, redirect_uri, metadata["token_endpoint"])


def finish_sign_in(started: SignIn, code: str) -> str:
    form = urlencode({"grant_type": "authorization_code", "client_id": started.client_id, "code": code,
                      "redirect_uri": started.redirect_uri, "code_verifier": started.verifier}).encode()
    request = urllib.request.Request(started.token_endpoint, data=form, method="POST",
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        token = _fetch_json(request, 10).get("access_token")
    except (OSError, ValueError):
        token = None
    if not token:
        raise SignInError("Beeper didn't complete the sign-in. Try again.")
    return token


def _register(metadata: dict, redirect_uri: str) -> str | None:
    endpoint = metadata.get("registration_endpoint")
    if not endpoint:
        return None
    body = json.dumps({"client_name": "OmniChat Bridge", "redirect_uris": [redirect_uri],
                       "grant_types": ["authorization_code"], "token_endpoint_auth_method": "none"}).encode()
    request = urllib.request.Request(endpoint, data=body, method="POST", headers={"Content-Type": "application/json"})
    try:
        return _fetch_json(request, 5).get("client_id")
    except (OSError, ValueError):
        return None


def _callback_handler(loop: asyncio.AbstractEventLoop, answer: asyncio.Future):
    def settle(result) -> None:
        if answer.done():
            return
        if isinstance(result, Exception):
            answer.set_exception(result)
        else:
            answer.set_result(result)

    class Callback(BaseHTTPRequestHandler):
        timeout = 10

        def do_GET(self):
            parts = urlsplit(self.path)
            query = parse_qs(parts.query)
            if parts.path != "/callback" or query.get("state", [""])[0] != getattr(self.server, "expected_state", None):
                self._reply(400, b"This sign-in link isn't for this OmniChat Bridge.")
                return
            if "error" in query:
                loop.call_soon_threadsafe(settle, SignInError("Beeper didn't allow the sign-in."))
                self._reply(200, b"The sign-in was cancelled. You can close this tab.")
                return
            loop.call_soon_threadsafe(settle, query.get("code", [""])[0])
            self._reply(200, SIGNED_IN_PAGE, "text/html; charset=utf-8")

        def _reply(self, status: int, body: bytes, kind: str = "text/plain; charset=utf-8"):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    return Callback


def _fetch_json(request, timeout: float) -> dict:
    """A JSON object from Beeper. Error answers raise ValueError, connection problems OSError."""
    try:
        with _LOCAL.open(request, timeout=timeout) as response:
            value = json.loads(response.read())
    except urllib.error.HTTPError as error:
        error.close()
        raise ValueError(f"Beeper answered {error.code}") from None
    if not isinstance(value, dict):
        raise ValueError("expected a JSON object")
    return value


def _random_text(size: int) -> str:
    return _base64url(secrets.token_bytes(size))


def _base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
