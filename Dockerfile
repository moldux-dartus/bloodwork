# syntax=docker/dockerfile:1.7

# Shared minimal runtime base (no compiler, no dev scripts, no dummy data)
FROM ubuntu:24.04 AS runtime-base

LABEL org.opencontainers.image.source="https://github.com/moldux-dartus/heem"
LABEL org.opencontainers.image.description="Heem — structured workout tracker written in Blood"

ENV DEBIAN_FRONTEND=noninteractive
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      tzdata

WORKDIR /app

ENV PUID=1000 \
    PGID=1000 \
    GYM_PORT=8080 \
    GYM_DB_PATH=/data/heem.db \
    GYM_SEEDS_DIR=/app/seeds \
    GYM_WEB_DIR=/app/web

EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["curl", "-fsS", "http://127.0.0.1:8080/api/health"]

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/app/heem"]

# Shared builder toolchain with pinned Blood v0.0.30
FROM ubuntu:24.04 AS builder-base

ENV DEBIAN_FRONTEND=noninteractive
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      git \
      build-essential \
      clang \
      lld

# Install official Blood v0.0.30 toolchain (SHA-256 verified by installer)
RUN curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh \
    && sh install.sh --version 0.0.30 \
    && rm -f install.sh

ENV PATH="/root/.blood/bin:${PATH}"

WORKDIR /src
COPY workspace.blood package.lock ./
COPY packages/shared/package.blood ./packages/shared/package.blood
COPY packages/server/package.blood ./packages/server/package.blood
COPY packages/app_ui/package.blood ./packages/app_ui/package.blood
COPY packages/web_wasm/package.blood ./packages/web_wasm/package.blood
COPY android/package.blood ./android/package.blood

# Build native server binary (parallel with build-wasm under BuildKit)
FROM builder-base AS build-server

ARG SKIP_TESTS=0

COPY packages ./packages
COPY android ./android
COPY seeds ./seeds
COPY web ./web

RUN --mount=type=cache,id=blood-cache-server,target=/root/.cache/blood \
    blood pkg fetch \
    && if [ "$SKIP_TESTS" != "1" ]; then blood check && blood test; fi \
    && mkdir -p /out \
    && BLOOD_CPU=generic blood build heem.main --release -o /out/heem \
    && chmod 755 /out/heem

# Build zero-import browser WebAssembly bundle (parallel with build-server under BuildKit)
FROM builder-base AS build-wasm

COPY packages ./packages
COPY android ./android

RUN --mount=type=cache,id=blood-cache-wasm,target=/root/.cache/blood \
    blood pkg fetch \
    && mkdir -p /out \
    && blood build heem_web.main --emit cdylib --target wasm32-unknown-unknown -o /out/heem.wasm

# CI runtime target: packages prebuilt runner artifacts staged under dist/
FROM runtime-base AS runtime-ci

COPY dist/heem /app/heem
COPY seeds /app/seeds
COPY web /app/web
COPY dist/heem.wasm /app/web/wasm/heem.wasm
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod 755 /app/heem /usr/local/bin/docker-entrypoint.sh \
    && chmod -R a+rX /app/seeds /app/web \
    && mkdir -p /data

# Default target for local `docker build .` / `docker compose build`
FROM runtime-base AS runtime

COPY --from=build-server /out/heem /app/heem
COPY seeds /app/seeds
COPY web /app/web
COPY --from=build-wasm /out/heem.wasm /app/web/wasm/heem.wasm
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod 755 /app/heem /usr/local/bin/docker-entrypoint.sh \
    && chmod -R a+rX /app/seeds /app/web \
    && mkdir -p /data
