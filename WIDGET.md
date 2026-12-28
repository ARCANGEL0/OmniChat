# OmniChat Even Hub Widget

OmniChat ships an Even Hub widget (Card + Expanded dashboard views) backed by a
`GET /v1/widget` data endpoint that returns unread message counts per network.

## How it works

1. `widget/manifest.json` tells Even Hub where to poll widget data
   (`data.endpoint`), every `data.interval.seconds` (300s).
2. Even Hub polls that URL from **its own cloud servers** — not from your
   phone or glasses.
3. The response must match `manifest.json`'s `responseMap`/`bindings`:
   `{ title, unreadCount, notifications[0..3] }`.
4. Widget containers bind to those fields and render on the G2 dashboard.

## The endpoint is user-configured — nothing is hardcoded

`widget/manifest.json` uses `__WIDGET_ENDPOINT__` as a placeholder. The build
fills it from `OMNICHAT_WIDGET_ENDPOINT`, the public URL of your own widget
service, and leaves the widget out when that variable isn't set (store builds):

```
__WIDGET_ENDPOINT__   ->   https://<your-public-host>/v1/widget
```

The widget service (`widget_service.py`) aggregates unread counts from a
user-configured Beeper Desktop server:

| Env var | Required | Meaning |
|---------|----------|---------|
| `BEEPER_BASE_URL` | Yes | Your Beeper server base URL (e.g. `http://100.x.y.z:23373` over Tailscale) |
| `BEEPER_TOKEN` | Yes | Beeper access token (Bearer) |
| `WIDGET_HOST` | No | Bind host (default `0.0.0.0`) |
| `WIDGET_PORT` | No | Bind port (default `8080`) |

Run it:

```
BEEPER_BASE_URL=http://100.x.y.z:23373 BEEPER_TOKEN=your-token \
  python3 widget_service.py
```

## If your Beeper is Tailscale-only (private 100.x.y.z)

Even Hub's cloud poller cannot reach private Tailscale addresses directly. Run
`widget_service.py` on a host Even Hub can reach and build with its public
`/v1/widget` address.

## Build and republish

On the OmniChat source machine:

```bash
OMNICHAT_WIDGET_ENDPOINT=https://<your-public-host>/v1/widget npm run build
                       # writes dist/widget/ with that endpoint; without it, the widget is left out
npm run pack           # evenhub pack app.json dist -o omnichat.ehpk --sdk-ver 0.0.16
npm run upload         # evenhub upload omnichat.ehpk -m "..."
npm run promote        # evenhub promote <version> --to beta
```

Beta channel testers receive the new build automatically.

## Response format

```json
{
  "title": "Notifications",
  "unread-count": "7",
  "notif-1": "WhatsApp — Maya: \"Are we still on for 6?\"",
  "notif-2": "Slack — Alex: Design review in 10 min",
  "notif-3": "Telegram — Product notes updated",
  "notif-4": "Discord — General: new message"
}
```

- Every key matches a widget container name from `layout.json` (title, unread-count, notif-1…notif-4).
- `unread-count` is a string (widget text containers render text).
- `notif-1…notif-4` are always present; empty strings pad unused slots.
- Max 256KB, responds within 15s per Even Hub widget contract.

The reference implementation (`widget_service.py`) returns this shape — see `_build_widget_payload()`.

## Security

- `BEEPER_TOKEN` is never embedded in `manifest.json` or URLs — it lives only
  in the widget service's environment.
- The relay worker (`relay/worker.js`) requires a matching `RELAY_TOKEN` and
  allowlists exact upstream origins only — not an open proxy.
- Never commit real `BEEPER_BASE_URL`, `BEEPER_TOKEN`, or `RELAY_TOKEN` values
  to source control.
