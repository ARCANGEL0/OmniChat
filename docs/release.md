# Release

## Build

```bash
npm ci
npm run type-check
npm run lint
npm test
npm run build
evenhub pack app.json dist --sdk-ver 0.0.16 -o omnichat.ehpk
```

The manifest targets SDK 0.0.16 and Even App 2.2.10. Package inputs must contain no credentials, real messages, local configuration, development logs, or personal screenshots.

## Private Even Hub build

First build:

```bash
evenhub create omnichat.ehpk \
  --name "OmniChat" \
  --tagline "Every Beeper network, beautifully organized on G2" \
  --description-file store-listing.md \
  --icon icon.png
```

Later versions: bump `version` in `app.json`, rebuild/repack, then:

```bash
evenhub upload omnichat.ehpk -m "Professional changelog summary"
evenhub ls com.arcxlo.omnichat --verbose
```

Builds remain Private. Do not submit for review or promote to beta/public from this workflow.

## Milestones

- `0.1.0`: account navigation and archive workspaces.
- `0.2.0`: phone/glasses visual system.
- `0.3.0`: voice and configurable STT.
- `1.0.0`: only after real-G2 and safe-chat acceptance in `docs/testing.md`.

Only stable checkpoints are uploaded. A missing earlier checkpoint is preferable to uploading an unverified build for ceremony.

## Git

Use focused, professional commits without attribution trailers. Pair stable manifest versions with matching source commits and Even Hub changelogs. Do not commit generated `.ehpk` files or local credentials.
