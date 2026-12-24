# OmniChat Even Hub Widget

OmniChat ships an Even Hub widget (Card + Expanded dashboard views) backed by a
`GET /v1/widget` data endpoint that returns unread message counts per network.

## How it works

1. `public/widget/manifest.json` tells Even Hub where to poll widget data
   (`data.endpoint`), every `data.interval.seconds` (300s).
2. Even Hub polls that URL from **its own cloud servers** — not from your
   phone or glasses.
3. The response must match `manifest.json`'s `responseMap`/`bindings`:
   `{ title, unreadCount, notifications[0..3] }`.
4. Widget containers bind to those fields and render on the G2 dashboard.

## The endpoint is user-configured — nothing is hardcoded

`manifest.json` uses `__WIDGET_ENDPOINT__` as a placeholder. Each user must
replace it with the public URL of their own widget service before building:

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

Even Hub's cloud poller cannot reach private Tailscale addresses directly. You
must expose the widget service publicly:

- **Cloudflare Worker relay** — `relay/worker.js` is a generic CORS proxy.
  Deploy it on `*.workers.dev`, allowlist your Beeper origin, and point
  `manifest.json` at `https://<worker>.workers.dev/proxy/https%3A%2F%2F<beeper>`.
  See `relay/README.md` for deploy steps.
- **Your own public host** — run `widget_service.py` on any host Even Hub can
  reach and point `manifest.json` at its `/v1/widget`.

## Build and republish

On the OmniChat source machine:

```bash
npm run build          # tsc + vite build -> dist/widget/ (layout.json + manifest.json)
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
