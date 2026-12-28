# Stage 1: Build standalone Bloodwork binary from source with pinned Blood v0.0.25
FROM ubuntu:24.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      git \
      build-essential \
      clang \
      lld \
    && rm -rf /var/lib/apt/lists/*

# Install official Blood v0.0.25 toolchain (SHA-256 verified by installer)
RUN curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh \
    && sh install.sh --version 0.0.25 \
    && rm -f install.sh

ENV PATH="/root/.blood/bin:${PATH}"

WORKDIR /src
COPY package.blood package.lock ./
RUN blood pkg fetch

COPY main.blood ./
COPY src ./src
COPY seeds ./seeds

RUN blood check \
    && blood test \
    && mkdir -p /out \
    && BLOOD_CPU=generic blood build gym_tracker.main --release -o /out/bloodwork \
    && chmod 755 /out/bloodwork

# Stage 2: Minimal runtime image (no compiler, no dev scripts, no dummy data)
FROM ubuntu:24.04

LABEL org.opencontainers.image.source="https://github.com/moldux-dartus/bloodwork"
LABEL org.opencontainers.image.description="Bloodwork — structured workout tracker written in Blood"

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      tzdata \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /out/bloodwork /app/bloodwork
COPY seeds /app/seeds
COPY web /app/web
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod 755 /app/bloodwork /usr/local/bin/docker-entrypoint.sh \
    && chmod -R a+rX /app/seeds /app/web \
    && mkdir -p /data

ENV PUID=1000 \
    PGID=1000 \
    GYM_PORT=8080 \
    GYM_DB_PATH=/data/bloodwork.db \
    GYM_SEEDS_DIR=/app/seeds \
    GYM_WEB_DIR=/app/web

EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["curl", "-fsS", "http://127.0.0.1:8080/api/health"]

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/app/bloodwork"]
