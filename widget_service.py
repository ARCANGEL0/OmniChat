"""OmniChat widget data service.

Exposes GET /v1/widget returning unread message counts aggregated from a
user-configured Beeper Desktop server.

Nothing here is hardcoded to any specific Beeper instance. Configure via
environment variables:

  BEEPER_BASE_URL   Base URL of your Beeper Desktop server
                    (e.g. http://100.x.y.z:23373 over Tailscale)
  BEEPER_TOKEN      Beeper access token (Bearer auth)
  WIDGET_HOST       Host to bind (default 0.0.0.0)
  WIDGET_PORT       Port to bind (default 8080)

Deploy this wherever Even Hub can reach it. If your Beeper server is only
reachable over Tailscale (private 100.x.y.z), Even Hub's cloud poller cannot
reach it directly — put this service behind a public endpoint (Cloudflare
Worker relay in relay/, your own VPS, etc.) and point manifest.json's
endpoint at that public URL.

Response shape (matches manifest.json responseMap/bindings):
  {
    "title": "Notifications",
    "unreadCount": "7",
    "notifications": [
      "WhatsApp — Maya: \"Are we still on for 6?\"",
      "Slack — Alex: Design review in 10 min",
      "Telegram — Product notes updated",
      "Discord — General: new message"
    ]
  }
"""

from __future__ import annotations

import os
import sys
from typing import Any

import requests
from flask import Flask, jsonify, Response

app = Flask(__name__)


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


BEEPER_BASE_URL = _env("BEEPER_BASE_URL")
BEEPER_TOKEN = _env("BEEPER_TOKEN")
WIDGET_HOST = _env("WIDGET_HOST", "0.0.0.0")
try:
    WIDGET_PORT = int(_env("WIDGET_PORT", "8080"))
except ValueError:
    WIDGET_PORT = 8080


def _beeper_headers() -> dict[str, str]:
    headers: dict[str, str] = {"Accept": "application/json"}
    if BEEPER_TOKEN:
        headers["Authorization"] = f"Bearer {BEEPER_TOKEN}"
    return headers


def _fetch_chats() -> list[dict[str, Any]]:
    """Fetch all chats across accounts from Beeper, following pagination."""
    if not BEEPER_BASE_URL:
        return []
    chats: list[dict[str, Any]] = []
    cursor: str | None = None
    for _ in range(12):  # hard page cap so a chatty cursor can't loop forever
        params: dict[str, str] = {}
        if cursor:
            params["cursor"] = cursor
            params["direction"] = "before"
        try:
            resp = requests.get(
                f"{BEEPER_BASE_URL}/v1/chats",
                params=params,
                headers=_beeper_headers(),
                timeout=15,
            )
            if resp.status_code != 200:
                break
            data = resp.json()
        except Exception:
            break
        page_chats = data.get("items") or data.get("chats") or []
        for chat in page_chats:
            if isinstance(chat, dict):
                chats.append(chat)
        cursor = data.get("oldestCursor") or data.get("cursor")
        if not data.get("hasMore") or not cursor:
            break
    return chats


def _build_widget_payload() -> dict[str, Any]:
    total_unread = 0
    notifications: list[str] = []
    for chat in _fetch_chats():
        unread = int(chat.get("unreadCount") or 0)
        total_unread += unread
        if unread > 0 and len(notifications) < 4:
            network = chat.get("accountID") or "Unknown"
            title = chat.get("title") or "Chat"
            notifications.append(f"{network} — {title}")
    # Pad to 4 entries so the widget always has 4 notification containers.
    while len(notifications) < 4:
        notifications.append("")
    return {
        "title": "Notifications",
        "unread-count": str(total_unread),
        "notif-1": notifications[0],
        "notif-2": notifications[1],
        "notif-3": notifications[2],
        "notif-4": notifications[3],
    }


@app.get("/v1/widget")
def widget() -> Response:
    if not BEEPER_BASE_URL or not BEEPER_TOKEN:
        return (
            jsonify(
                {
                    "error": "widget service not configured",
                    "hint": "Set BEEPER_BASE_URL and BEEPER_TOKEN environment variables",
                }
            ),
            503,
        )
    return jsonify(_build_widget_payload())


@app.get("/healthz")
def health() -> Response:
    return jsonify({"status": "ok"})


def main() -> None:
    missing = [name for name, value in (("BEEPER_BASE_URL", BEEPER_BASE_URL), ("BEEPER_TOKEN", BEEPER_TOKEN)) if not value]
    if missing:
        print(
            f"omnichat-widget: missing required env vars: {', '.join(missing)}",
            file=sys.stderr,
        )
        print(
            "Set BEEPER_BASE_URL and BEEPER_TOKEN before starting.",
            file=sys.stderr,
        )
        sys.exit(2)
    app.run(host=WIDGET_HOST, port=WIDGET_PORT)


if __name__ == "__main__":
    main()
