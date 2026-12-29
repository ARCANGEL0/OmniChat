# Build from the repository root (compose does this): the relay shares the wire format in src/relay with the app.
FROM oven/bun:1.3-alpine
WORKDIR /app
COPY src/relay/wire.ts src/relay/bytes.ts ./src/relay/
COPY relay/src ./relay/src
RUN mkdir /data && chown bun:bun /data
USER bun
# The filesystem is read-only at runtime, so Bun must not try to cache transpiled files.
ENV RELAY_DATA=/data RELAY_PORT=8080 RELAY_STATS_PORT=8081 RELAY_STATS_HOST=127.0.0.1 BUN_RUNTIME_TRANSPILER_CACHE_PATH=0
CMD ["bun", "relay/src/main.ts"]
