# syntax=docker/dockerfile:1
#
# One Dockerfile, two images, chosen with a build arg:
#   docker build -t core-keeper .                              # headless: game server only (default)
#   docker build -t core-keeper-gui --build-arg VARIANT=gui .  # + Go manager and web dashboard (Alpine.js)
#
# Base images are pinned by version AND digest; Dependabot bumps both.
# Image size is dominated by Mesa's llvmpipe (LLVM ~112 MB): the game requires OpenGL 4.5, which on
# a headless host only the software renderer provides. The game files (~0.6 GB) are NOT in the image;
# they are downloaded by SteamCMD into the /server/game volume.
ARG VARIANT=headless
ARG GPU=false

# ---------------------------------------------------------------- lightweight UI deps (gui variant only)
# Exact pins + lockfile; no lifecycle scripts run. check-deps fails on any drift from the reviewed allowlist.
FROM docker.io/library/node:24.22.0-alpine@sha256:429bdfbc204b4eabc6438e6d34e4e9d8dd2ca1df8289bcd78cdd3c5db387b7a5 AS ui-builder
WORKDIR /ui
COPY ui/package.json ui/package-lock.json ui/.npmrc ./
RUN npm ci --ignore-scripts
COPY ui/scripts scripts
COPY ui/deps-allowlist.json ui/vendor.sha256 ./
RUN node scripts/vendor.mjs && node scripts/check-deps.mjs

# ---------------------------------------------------------------- manager daemon (gui variant only)
FROM golang:1.27.4-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS go-builder
ARG APP_VERSION=v0.2.2
WORKDIR /app/server
COPY server/go.mod server/go.sum ./
RUN go mod download && go mod verify
COPY server/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w -X main.Version=${APP_VERSION}" -o corekeeper-manager .

# ---------------------------------------------------------------- shared runtime base
FROM ubuntu:22.04@sha256:b000e69a50ff940390233025e7a337fb8469b509e2334fa4d018ac30f3e18cdb AS base
LABEL org.opencontainers.image.description="Unofficial Core Keeper Dedicated Server container (Steam SDR / direct connect). Not affiliated with Pugstorm."
LABEL org.opencontainers.image.source="https://github.com/nidduzzi/core-keeper-dedicated-server"
LABEL org.opencontainers.image.authors="Fork of libzonda/core-keeper-dedicated-server"

ARG UID=1000
ARG GID=1000
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8

# Only what the game and SteamCMD need (no curl/wget/locales/audio/GLU/procps). libgl1-mesa-dri and
# libllvm15 arrive as dependencies of xvfb and are REQUIRED (llvmpipe provides OpenGL 4.5).
# User, directories and ownership are all fixed here at build time so nothing needs root at runtime.
RUN dpkg --add-architecture i386 && \
    apt-get update && \
    echo steam steam/question select "I AGREE" | debconf-set-selections && \
    echo steam steam/license note '' | debconf-set-selections && \
    apt-get install -y --no-install-recommends \
        ca-certificates tini xvfb libxi6 lib32gcc-s1 steamcmd && \
    ln -sf /usr/games/steamcmd /usr/bin/steamcmd && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/* /usr/share/doc /usr/share/man /usr/share/info /usr/share/lintian && \
    groupadd --gid ${GID} steam && \
    useradd --create-home --uid ${UID} --gid ${GID} --shell /bin/bash steam && \
    mkdir -p /server/game /server/data /tmp/.X11-unix && \
    chmod 1777 /tmp/.X11-unix && \
    chown -R steam:steam /server /home/steam

ENV GAME_PATH=/server/game DATA_PATH=/server/data
# Keep Mesa's compiled-shader cache in the data volume. Without it, llvmpipe recompiles the game's
# shaders on every fresh container (~2 min startup); with it, restarts take ~20 s. The cache is ~2 MB.
ENV MESA_SHADER_CACHE_DIR=/server/data/.cache/mesa MESA_SHADER_CACHE_MAX_SIZE=1G
USER steam
WORKDIR /server
# Declared after the chown so volumes keep steam ownership
VOLUME ["/server/data", "/server/game"]
EXPOSE 27015/udp 27016/udp
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/entrypoint.sh"]

# ---------------------------------------------------------------- optional GPU rendering
# Opt in at build time:  --build-arg GPU=true   (adds ~16 MB). At runtime pass the render node, e.g.
#   --device /dev/dri/renderD128   (rootless Podman: --userns=keep-id; Docker: add --group-add for the node's group)
# The game then renders through VirtualGL's EGL backend on that GPU instead of Mesa's software renderer
# (USE_GPU=off forces software). VirtualGL is pinned by version and sha256 (Dependabot cannot track it:
# bump both lines by hand, after the release is at least a week old).
FROM base AS runtime-false
FROM base AS runtime-true
USER root
ADD --checksum=sha256:df3f7788ce41b182a47c0d298e5cd6d2d63579522cb41825970b7726e825485e \
    https://github.com/VirtualGL/virtualgl/releases/download/3.1.5/virtualgl_3.1.5_amd64.deb /tmp/vgl.deb
RUN apt-get update && \
    apt-get install -y --no-install-recommends /tmp/vgl.deb libegl-mesa0 libgbm1 && \
    apt-get clean && rm -rf /var/lib/apt/lists/* /tmp/vgl.deb /usr/share/doc /usr/share/man
USER steam
FROM runtime-${GPU} AS runtime
COPY --chmod=0755 scripts/gpu.sh /usr/local/bin/gpu.sh

# ---------------------------------------------------------------- variant: headless
FROM runtime AS headless
ENV NETWORK_MODE=sdr WORLD_INDEX=0 WORLD_NAME="Core Keeper Server" MAX_PLAYERS=10 WORLD_MODE=0 \
    PORT=27015 BIND_IP=0.0.0.0 AUTO_UPDATE=true
COPY --chmod=0755 scripts/headless-entrypoint.sh /usr/local/bin/entrypoint.sh

# ---------------------------------------------------------------- variant: gui
FROM runtime AS gui
ENV UI_DIR=/server/ui WEB_PORT=8080 NETWORK_MODE=sdr AUTO_UPDATE=true AUTO_START=true
# Listen on all interfaces inside the container; publish the port on 127.0.0.1 only (see docker-compose.yml).
# A panel password (user: admin) is generated into $DATA_PATH/.admin_password unless ADMIN_PASSWORD is set.
ENV BIND_ADDR=0.0.0.0
# Lightweight Alpine.js UI served at /ui/: our static files plus the two checked, self-contained vendor files
COPY --chown=steam:steam ui/index.html ui/icon.svg ui/manifest.webmanifest /server/ui/
COPY --chown=steam:steam ui/css /server/ui/css
COPY --chown=steam:steam ui/js /server/ui/js
COPY --chown=steam:steam ui/locales /server/ui/locales
COPY --chown=steam:steam ui/views /server/ui/views
COPY --from=ui-builder --chown=steam:steam /ui/vendor /server/ui/vendor
COPY --from=go-builder --chmod=0755 /app/server/corekeeper-manager /usr/local/bin/corekeeper-manager
COPY --chmod=0755 scripts/entrypoint.sh /usr/local/bin/entrypoint.sh
EXPOSE 8080/tcp
# bash /dev/tcp instead of curl keeps the image small; /healthz needs no login
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/${WEB_PORT}; printf 'GET /healthz HTTP/1.0\\r\\n\\r\\n' >&3; head -n1 <&3 | grep -q ' 200 '"]

# ---------------------------------------------------------------- selected output
FROM ${VARIANT} AS final
