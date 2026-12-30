"""Everything a paired phone can ask this computer to do. Nothing else gets through."""

from __future__ import annotations

import asyncio
import re
import urllib.error
import urllib.request
from urllib.parse import urlsplit

from .beeper import Beeper, BeeperUnreachable, keep_headers

METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE"}
#: Beeper's REST API only. OAuth, MCP and the event socket are not the phone's business.
BEEPER_PATH = re.compile(r"/v1/(?!ws(?:[/?]|\Z))[^?#]*(\?[^#]*)?")
HAS_SCHEME = re.compile(r"^[a-z][a-z\d+.-]*://", re.IGNORECASE)


async def handle_request(message: dict, beeper: Beeper, fetch=None) -> dict:
    """Answers one request from a paired phone. Never raises: failures become error responses."""
    fetch = fetch or fetch_url
    request_id = message.get("id")
    method = message.get("method")
    headers = message.get("headers") or {}
    body = message.get("body")
    if method not in METHODS:
        return refuse(request_id)

    if message.get("t") == "req":
        path = message.get("path") or ""
        if not allowed_path(path):
            return refuse(request_id)
        try:
            response = await beeper.call(method, path, without_authorization(headers), body)
        except BeeperUnreachable:
            return {"t": "res", "id": request_id, "status": 503, "headers": {"x-omnichat-error": "beeper-unreachable"}}
        return {"t": "res", "id": request_id, "status": response.status, "headers": response.headers, "body": response.body}

    # A speech or AI server the user set up in OmniChat, called from this computer. Local servers
    # such as Ollama are often configured without a scheme; they speak plain HTTP.
    url = message.get("url") or ""
    if not HAS_SCHEME.match(url):
        url = "http://" + url
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.netloc or has_control_characters(url):
        return refuse(request_id)
    try:
        status, response_headers, response_body = await fetch(url, method, headers, body if method != "GET" else None)
    except Exception:
        return {"t": "res", "id": request_id, "status": 502, "headers": {"x-omnichat-error": "endpoint-unreachable"}}
    return {"t": "res", "id": request_id, "status": status, "headers": response_headers, "body": response_body}


async def fetch_url(url: str, method: str, headers: dict, body: bytes | None) -> tuple[int, dict, bytes]:
    def run() -> tuple[int, dict, bytes]:
        request = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                return response.status, keep_headers(response.headers), response.read()
        except urllib.error.HTTPError as error:
            with error:
                return error.code, keep_headers(error.headers), error.read()

    return await asyncio.to_thread(run)


def allowed_path(path: str) -> bool:
    if has_control_characters(path) or not BEEPER_PATH.fullmatch(path):
        return False
    return ".." not in re.split(r"[?#]", path)[0].split("/")


def has_control_characters(text: str) -> bool:
    return any(ord(char) <= 32 or ord(char) == 127 for char in text)


def refuse(request_id) -> dict:
    return {"t": "res", "id": request_id, "status": 403, "headers": {"x-omnichat-error": "not-allowed"}}


def without_authorization(headers: dict) -> dict:
    return {name: value for name, value in headers.items() if name.lower() != "authorization"}
