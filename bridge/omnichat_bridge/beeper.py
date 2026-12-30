"""Talks to Beeper Desktop or Beeper Server on this computer. Only the Bridge holds the token."""

from __future__ import annotations

import asyncio
import http.client
import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable, Mapping

from websockets.asyncio.client import connect

# Beeper is on this computer; a proxy set for the internet must not get in the way.
_LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))


@dataclass
class BeeperResponse:
    status: int
    headers: dict
    body: bytes


class BeeperUnreachable(OSError):
    pass


def keep_headers(headers: Mapping) -> dict:
    """The phone needs the body type and retry-after; cookies and hop-by-hop headers stay here."""
    lowered = {name.lower(): value for name, value in headers.items()}
    return {name: lowered[name] for name in ("content-type", "retry-after") if lowered.get(name)}


class Beeper:
    def __init__(self, base_url: str, token: Callable[[], str | None], events_url: str | None = None):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.events_url = events_url or ("ws" + self.base_url[4:] + "/v1/ws")

    async def call(self, method: str, path: str, headers: dict | None = None, body: bytes | None = None) -> BeeperResponse:
        return await asyncio.to_thread(self._call, method, path, headers or {}, body, 60)

    async def status(self) -> str:
        """ok, signed-out or unreachable. /v1/info answers without a token, so ask for something that needs one."""
        if not self.token():
            return "signed-out"
        try:
            response = await asyncio.to_thread(self._call, "GET", "/v1/accounts", {}, None, 5)
        except BeeperUnreachable:
            return "unreachable"
        if response.status in (401, 403):
            return "signed-out"
        return "ok" if 200 <= response.status < 300 else "unreachable"

    def events(self, on_event: Callable[[str], None], on_live: Callable[[bool], None]) -> Callable[[], None]:
        """Beeper's live events until the returned function is called. Reconnects by itself;
        on_live(False) tells the phone to fall back to checking now and then."""
        task = asyncio.ensure_future(self._watch(on_event, on_live))
        return task.cancel

    def _call(self, method: str, path: str, headers: dict, body: bytes | None, timeout: float) -> BeeperResponse:
        request = urllib.request.Request(
            self.base_url + path,
            data=body if body and method not in ("GET", "HEAD") else None,
            headers={**headers, "Authorization": f"Bearer {self.bearer()}"},
            method=method,
        )
        try:
            with _LOCAL.open(request, timeout=timeout) as response:
                return BeeperResponse(response.status, keep_headers(response.headers), response.read())
        except urllib.error.HTTPError as error:
            with error:
                return BeeperResponse(error.code, keep_headers(error.headers), error.read())
        except (urllib.error.URLError, OSError, http.client.HTTPException, ValueError) as error:
            # Includes Beeper quitting halfway through an answer. The message never carries the token.
            raise BeeperUnreachable(type(error).__name__) from None

    def bearer(self) -> str:
        # A token pasted from a file can end in a line break, which no HTTP header may carry.
        return (self.token() or "").strip()

    async def _watch(self, on_event: Callable[[str], None], on_live: Callable[[bool], None]) -> None:
        subscribe = json.dumps({"type": "subscriptions.set", "requestID": "omnichat", "chatIDs": ["*"]})
        while True:
            try:
                async with connect(self.events_url, additional_headers={"Authorization": f"Bearer {self.bearer()}"}, open_timeout=5) as socket:
                    await socket.send(subscribe)
                    async for data in socket:
                        if not isinstance(data, str):
                            continue
                        kind = event_type(data)
                        if kind == "subscriptions.updated":
                            on_live(True)
                        elif kind and (kind.endswith(".upserted") or kind.endswith(".deleted")):
                            on_event(data)
            except asyncio.CancelledError:
                raise
            except Exception:
                pass
            on_live(False)
            await asyncio.sleep(3)


def event_type(data: str) -> str | None:
    try:
        kind = json.loads(data).get("type")
    except (ValueError, AttributeError):
        return None
    return kind if isinstance(kind, str) else None
