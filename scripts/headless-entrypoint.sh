#!/bin/bash
# Core Keeper headless entrypoint: optionally update the game via SteamCMD, start Xvfb, run the server.
set -euo pipefail

GAME_PATH="${GAME_PATH:-/server/game}"
DATA_PATH="${DATA_PATH:-/server/data}"

for d in "$GAME_PATH" "$DATA_PATH"; do
    if [ ! -w "$d" ]; then
        echo "[Server] ERROR: $d is not writable by uid $(id -u). Chown the bind mount to that uid," >&2
        echo "[Server]        use a named volume, or rootless podman with --userns=keep-id." >&2
        exit 1
    fi
done

if [ "${AUTO_UPDATE:-true}" = "true" ] || [ ! -x "$GAME_PATH/CoreKeeperServer" ]; then
    echo "[Server] Updating Core Keeper Dedicated Server (1963720)..."
    steamcmd +force_install_dir "$GAME_PATH" +login anonymous +app_update 1963720 validate +quit
fi

mkdir -p "$HOME/.steam/sdk64" "${MESA_SHADER_CACHE_DIR:-/tmp/mesa-cache}"
echo '1621690' > "$GAME_PATH/steam_appid.txt"
[ -f "$GAME_PATH/linux64/steamclient.so" ] && ln -sf "$GAME_PATH/linux64/steamclient.so" "$HOME/.steam/sdk64/steamclient.so"

# -logfile - sends the Unity log to stdout so `docker logs` works.
ARGS=(-batchmode -logfile - -datapath "$DATA_PATH" -world "${WORLD_INDEX:-0}" -maxplayers "${MAX_PLAYERS:-10}" -worldmode "${WORLD_MODE:-0}")
[ -n "${WORLD_NAME:-}" ] && ARGS+=(-worldname "$WORLD_NAME")
[ -n "${WORLD_SEED:-}" ] && ARGS+=(-worldseed "$WORLD_SEED")
if [ "${NETWORK_MODE:-sdr}" = "direct" ]; then
    ARGS+=(-ip "${BIND_IP:-0.0.0.0}" -port "${PORT:-27015}")
    [ -n "${SERVER_PASSWORD:-}" ] && ARGS+=(-password "$SERVER_PASSWORD")
else
    [ -n "${GAME_ID:-}" ] && ARGS+=(-gameid "$GAME_ID")
fi

# Unity needs an X display even in -batchmode (part of world generation runs on the GPU,
# which here is Mesa's llvmpipe software renderer: OpenGL 4.5 is required).
rm -f /tmp/.X99-lock
Xvfb :99 -screen 0 640x480x16 -nolisten tcp >/dev/null 2>&1 &
for _ in $(seq 1 50); do [ -e /tmp/.X99-lock ] && break; sleep 0.1; done
export DISPLAY=:99
export LD_LIBRARY_PATH="$GAME_PATH:$GAME_PATH/linux64:${LD_LIBRARY_PATH:-}"

echo "[Server] Launching Core Keeper Dedicated Server (${NETWORK_MODE:-sdr} mode)..."
# shellcheck source=gpu.sh
. /usr/local/bin/gpu.sh
# shellcheck disable=SC2086  # GAME_WRAPPER is a command line, split on purpose
exec $GAME_WRAPPER "$GAME_PATH/CoreKeeperServer" "${ARGS[@]}"
