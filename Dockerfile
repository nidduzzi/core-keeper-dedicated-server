# syntax=docker/dockerfile:1

ARG APP_VERSION=v0.2.2

# -------------------------------------------------------------
# Stage 1: Build Flutter Web Frontend
# -------------------------------------------------------------
# Base images are pinned by version AND digest; Dependabot (docker ecosystem) bumps both.
FROM ghcr.io/cirruslabs/flutter:3.44.0@sha256:46691e311715845de03a3ba4753a475476936805b29431b1f00f1816981033f8 AS web-builder
ARG APP_VERSION
WORKDIR /app/web
COPY web/pubspec.yaml web/pubspec.lock ./
RUN flutter pub get --enforce-lockfile
COPY web/ ./
RUN flutter build web --release --no-wasm-dry-run --dart-define=APP_VERSION=${APP_VERSION} && \
    sed -i '/sourceMappingURL=.*\.map/d' build/web/*.js 2>/dev/null || true

# -------------------------------------------------------------
# Stage 2: Build Go Server Manager Daemon
# -------------------------------------------------------------
FROM golang:1.27.4-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS go-builder
ARG APP_VERSION
WORKDIR /app/server
RUN apk add --no-cache git
COPY server/go.mod server/go.sum ./
RUN go mod download && go mod verify
COPY server/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w -X main.Version=${APP_VERSION}" -o corekeeper-manager .

# -------------------------------------------------------------
# Stage 3: Production Runtime
# -------------------------------------------------------------
FROM ubuntu:22.04@sha256:b000e69a50ff940390233025e7a337fb8469b509e2334fa4d018ac30f3e18cdb

LABEL maintainer="Core Keeper Dedicated Server Community"
LABEL org.opencontainers.image.description="Unofficial Core Keeper Dedicated Server container with Steam SDR, Direct Connect, and a Flutter Web management dashboard. Not affiliated with Pugstorm."
LABEL org.opencontainers.image.source="https://github.com/nidduzzi/core-keeper-dedicated-server"
LABEL org.opencontainers.image.authors="Fork of libzonda/core-keeper-dedicated-server"

ENV DEBIAN_FRONTEND=noninteractive
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8

# Container internal paths
ENV GAME_PATH=/server/game
ENV DATA_PATH=/server/data
ENV WEB_DIR=/server/web
ENV WEB_PORT=8080
# Listen on all interfaces inside the container; publish the port on 127.0.0.1 only (see docker-compose.yml).
# A panel password (user: admin) is generated into $DATA_PATH/.admin_password unless ADMIN_PASSWORD is set.
ENV BIND_ADDR=0.0.0.0

# Server default arguments (default network mode is the Steam Datagram Relay)
ENV NETWORK_MODE=sdr
ENV SERVER_NAME="Core Keeper Server"
ENV WORLD_INDEX=0
ENV WORLD_NAME="libzonda's Dedicated Server"
ENV WORLD_SEED=0
ENV WORLD_MODE=0
ENV MAX_PLAYERS=10
ENV PORT=27015
ENV BIND_IP=0.0.0.0
ENV AUTO_START=true
ENV AUTO_UPDATE=true

# Install base dependencies, SteamCMD, and Xvfb for Unity headless support
RUN dpkg --add-architecture i386 && \
    apt-get update && \
    echo steam steam/question select "I AGREE" | debconf-set-selections && \
    echo steam steam/license note '' | debconf-set-selections && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        wget \
        locales \
        xvfb \
        libxi6 \
        libglu1-mesa \
        libpulse0 \
        libasound2 \
        lib32gcc-s1 \
        steamcmd \
        procps \
        tar \
        gzip && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Setup symlink for steamcmd
RUN ln -sf /usr/games/steamcmd /usr/bin/steamcmd

# Non-root user with a fixed UID/GID (override with --build-arg to match your host user).
# All directories are created and chowned at BUILD time, so nothing needs root at runtime
# and named volumes inherit the right owner.
ARG UID=1000
ARG GID=1000
RUN groupadd --gid ${GID} steam && \
    useradd --create-home --uid ${UID} --gid ${GID} --shell /bin/bash steam && \
    mkdir -p /server/game /server/data /server/web /tmp/.X11-unix && \
    chmod 1777 /tmp/.X11-unix && \
    chown -R steam:steam /server /home/steam

USER steam

# Pre-bootstrap steamcmd so first launch does not download client files
RUN steamcmd +quit || true

# Copy compiled Flutter Web artifacts
COPY --from=web-builder --chown=steam:steam /app/web/build/web /server/web

# Copy compiled Go Manager binary
COPY --from=go-builder --chmod=0755 /app/server/corekeeper-manager /usr/local/bin/corekeeper-manager

# Copy entrypoint script
COPY --chmod=0755 scripts/entrypoint.sh /usr/local/bin/entrypoint.sh

WORKDIR /server

# Declared after the chown above so volumes keep steam ownership
VOLUME ["/server/data", "/server/game"]

# Expose Web Management Port and Direct Connect UDP Game Ports
EXPOSE 8080/tcp
EXPOSE 27015/udp
EXPOSE 27016/udp

# Healthcheck checking Web Manager API
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:${WEB_PORT}/healthz || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

