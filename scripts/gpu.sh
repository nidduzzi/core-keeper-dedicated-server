#!/usr/bin/env bash
# Sourced by the entrypoints. Sets GAME_WRAPPER to a VirtualGL command when the GPU build is
# installed, a DRI render node is present and USE_GPU is not "off". Otherwise leaves it empty
# and the game renders in software (Mesa llvmpipe).
GAME_WRAPPER="${GAME_WRAPPER:-}"
VGL=/opt/VirtualGL/bin
if [ -z "$GAME_WRAPPER" ] && [ "${USE_GPU:-auto}" != "off" ]; then
    if [ ! -x "$VGL/vglrun" ]; then
        [ "${USE_GPU:-auto}" = "on" ] && echo "[GPU] USE_GPU=on but this image was built without GPU support (--build-arg GPU=true); using software rendering" >&2
    elif ! ls /dev/dri/renderD* >/dev/null 2>&1; then
        [ "${USE_GPU:-auto}" = "on" ] && echo "[GPU] USE_GPU=on but no /dev/dri/renderD* is visible (pass --device /dev/dri/renderD128); using software rendering" >&2
    else
        # VirtualGL addresses EGL devices by id (egl0, egl1, ...), not by path. Pick the first one that
        # is a real GPU, i.e. whose renderer is not one of Mesa's software rasterizers.
        for id in ${VGL_DEVICE:-$("$VGL/eglinfo" -e 2>/dev/null | sed -n 's/^EGL device ID: \(egl[0-9]*\).*/\1/p')}; do
            r=$("$VGL/eglinfo" "$id" -B 2>/dev/null | sed -n 's/^OpenGL renderer string: //p' | head -1)
            case "$r" in
                ""|*llvmpipe*|*softpipe*|*swrast*) continue ;;
            esac
            GAME_WRAPPER="$VGL/vglrun -d $id"
            echo "[GPU] Rendering on $r ($id) via VirtualGL"
            break
        done
        [ -z "$GAME_WRAPPER" ] && echo "[GPU] No usable GPU found through EGL; using software rendering (llvmpipe)" >&2
    fi
fi
export GAME_WRAPPER
