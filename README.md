<div align="center">

<img src="./logo.png" alt="Core Keeper Server Manager Logo" width="120" height="120" />

# Core Keeper Dedicated Server & Web Manager

English | [简体中文](README_zh-CN.md)

![Core Keeper Dedicated Server](https://img.shields.io/badge/Core%20Keeper-Dedicated%20Server-orange?style=flat-square&logo=steam)
![Steam App ID](https://img.shields.io/badge/Steam%20AppID-1963720-blue?style=flat-square)
![Network Mode](https://img.shields.io/badge/Network%20Mode-Steam%20SDR%20%7C%20Direct-green?style=flat-square)
![Alpine.js](https://img.shields.io/badge/Web%20UI-Alpine.js-8BC0D0?style=flat-square&logo=alpinedotjs)
[![Docker Pulls](https://img.shields.io/docker/pulls/libzonda/core-keeper-dedicated-server?style=flat-square&logo=docker)](https://hub.docker.com/r/libzonda/core-keeper-dedicated-server)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker)
![License](https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square)

An all-in-one, production-ready Docker image for **Core Keeper Dedicated Server**, featuring **Multi-Instance Support**, **Steam SDR relay (no port forwarding required)**, **Direct Connect**, and a lightweight **Alpine.js web management dashboard**.

</div>

> [!IMPORTANT]
> **This is an unofficial community fork** of [libzonda/core-keeper-dedicated-server](https://github.com/libzonda/core-keeper-dedicated-server) by **libzonda** — all credit for the original manager, dashboard and Docker image goes to them. It is not affiliated with or endorsed by Pugstorm (the makers of Core Keeper).
>
> **Changes in this fork**
> - 🔒 **The web panel is no longer open to everyone.** It binds to `127.0.0.1` by default; when bound to a network address it requires a login (user `admin`), and cross-site requests and WebSocket connections are rejected (the wildcard CORS policy was removed).
> - 🗑️ **Deletes are recoverable.** Deleting an instance or world moves its data into a `.trash` folder instead of erasing it.
> - 👤 **The container runs as a non-root user**, with ownership fixed at build time.
> - 📌 **Dependencies are pinned** (base images by version and digest, GitHub Actions by commit SHA, npm packages by exact version and lockfile) and Dependabot proposes updates with a 7-day cooldown.
> - 🪶 **The Flutter web UI was replaced** by an Alpine.js dashboard (same JSON API, all seven languages, no Flutter toolchain, much faster builds and a smaller image). The desktop clients were dropped; use the browser or install the page as a PWA.
>
> Published Docker images and any desktop builds referenced in the upstream docs belong to the upstream project, not this fork. Build this fork from source (`docker compose up -d --build`).

<div align="center">

<br />

[![Dashboard Overview](./screenshots/01_overview.png)](./screenshots/01_overview.png)

</div>

---

## 🌟 Highlights & Features

- 🖥️ **Full Web Visual Management**: Complete browser-based GUI built with Alpine.js. Control server lifecycle, view real-time WebSocket console logs, configure server parameters, and monitor process metrics with zero terminal operations.
- 🏢 **Multi-Instance Management**: Run multiple isolated server instances simultaneously in a single container. Easily create, switch, start/stop, and configure instances with dedicated worlds, ports, admins, and runtime sandboxes.
- 🚀 **Dual Network Modes (SDR / Direct Connect)**:
  - **Steam SDR (Default)**: Official Steam Datagram Relay. Generates a Game ID on launch—join directly with **no public IP or router port forwarding required**.
  - **Direct Connect**: Traditional UDP direct connection with custom IP, port, and password for LAN or low-latency dedicated hosts.
- 🛡️ **Network Proxy & Clash Integration**: Built-in support for HTTP, SOCKS5, and Clash REST API proxies. Connect your Clash controller to switch nodes on-the-fly and accelerate SteamCMD updates, SDR handshakes, and overseas mod downloads.
- 👑 **In-Game Admin Management**: Visually add, modify, and remove in-game administrators (`Admins.json`) with automatic 17-digit Steam64 ID validation and permission tiers (Superadmin / Admin).
- 🌍 **Multi-World Save Switch, Export & Import**: Manage official world slots (0–29). Switch active worlds on-the-fly, rename saves, import external single-player worlds directly, and export backups (`.world.gzip`) with one click.
- 🧩 **Comprehensive Mod Management (Mods)**:
  - **Steam Workshop**: Paste any Workshop URL or Item ID to install directly—**no configuration required**.
  - **Mod.io Platform**: Built-in Mod.io REST API integration with global API key configuration, supporting mod search, installation via links/slugs, and one-click auto-updates across all instances.
  - **Local Upload**: Upload local `.zip` mod packages with automatic manifest parsing and deployment.
- 🔔 **Discord Webhook Notifications**: Built-in Discord Webhook integration per instance. Real-time notifications for server online/offline, crashes (with error log excerpt), and player join/leave events. Fully customizable embed colors, titles, and message templates with one-click test notification and optional proxy routing support.

---

## 📸 Screenshots

| 🖥️ Server Dashboard & Overview | 🏢 Multi-Instance Management |
| :---: | :---: |
| [![Server Dashboard](./screenshots/01_overview.png)](./screenshots/01_overview.png) | [![Multi-Instance Management](./screenshots/02_instances.png)](./screenshots/02_instances.png) |

| 📜 Live Logs & WebSocket Console | ⚙️ Server Configuration & Proxy Settings |
| :---: | :---: |
| [![Live Logs & Console](./screenshots/03_log_track.png)](./screenshots/03_log_track.png) | [![Server Configuration](./screenshots/04_server_config.png)](./screenshots/04_server_config.png) |

| 👑 In-Game Admin Management | 🌍 World Save Management & Backup |
| :---: | :---: |
| [![In-Game Admins](./screenshots/05_admins.png)](./screenshots/05_admins.png) | [![World Save Management](./screenshots/06_worlds.png)](./screenshots/06_worlds.png) |

| 🧩 Integrated Mod Manager (Steam Workshop & Mod.io) | 🔔 Discord Webhook Notifications |
| :---: | :---: |
| [![Integrated Mod Manager](./screenshots/07_mod_manager.png)](./screenshots/07_mod_manager.png) | [![Discord Webhook Notifications](./screenshots/08_discord.png)](./screenshots/08_discord.png) |

---

## 🚀 Quick Start (Docker Compose)

### 1. docker-compose.yml

Create a `docker-compose.yml` file in your project directory:

```yaml
services:
  core-keeper-server:
    # Build this fork from source (published upstream images do not include the changes above):
    build: .
    image: core-keeper-dedicated-server:local
    container_name: core-keeper-server
    restart: unless-stopped
    ports:
      # Web Management Dashboard (localhost only; see Security below to expose it)
      - "127.0.0.1:8080:8080"
      # UDP ports for Direct Connect instances: publish exactly the ports your instances use
      # (each instance has a fixed port, set in the dashboard; it also uses port+1 for queries).
      # To add an instance on 27025, add a line "27025:27025/udp" and recreate the container.
      # Steam relay (SDR) instances need no published port. Avoid 27036 (Steam client).
      - "27015:27015/udp"
    environment:
      # Web Dashboard Port (Default: 8080)
      - WEB_PORT=8080
      # Panel password for user "admin" (optional; generated on first start if empty)
      # - ADMIN_PASSWORD=change-me
    volumes:
      # Persistent storage (all instances, configs, saves, and shared mods)
      # The :Z suffix lets SELinux hosts (Fedora, RHEL) with Podman use the bind mounts; Docker without SELinux ignores it.
      - ./server-data:/server/data:Z
      # Game server binaries (auto-downloaded & updated via SteamCMD)
      - ./server-game:/server/game:Z
```

> [!TIP]
> **No per-instance parameters are needed in `docker-compose.yml`!**
> All instance configurations (World Name, Seed, Difficulty, Max Players, Network Mode, Game Port, Admins, and Mods) are created and managed visually in the Web Dashboard. If you exclusively use **Steam SDR mode**, you don't even need to expose any UDP port range.

### 2. Start Container

```bash
docker compose up -d --build
```

### 3. Access Web Dashboard

Open **`http://localhost:8080`** in your browser (log in as `admin`; the generated password is in `server-data/.admin_password`) to manage server instances, view live logs, install mods, and configure worlds.

---

## 🧭 First run: from install to a running world

Open the dashboard. With no instances yet, the Overview page shows a three-step guide:

1. **Game files.** One button downloads the dedicated server through Valve's SteamCMD (about 0.5 GB) and shows its progress. Nothing to install by hand; the native app fetches SteamCMD itself.
2. **A world.** Choose *Start a new world* (name, game mode, and how friends join: a Game ID over Steam relay needs no port forwarding, IP + port is the advanced option) or *Continue an existing world*.
3. **Share it.** Once it runs, the Game ID (or IP:port) is shown with a copy button.

Slot, port and instance name are picked for you; the Instances page still has them for anyone who wants control.

### Find my saves

*Continue an existing world* has a **Find my saves** button. It does nothing until you press it, and then only **reads**: it looks at the usual save folders for your system (Windows `AppData\LocalLow\Pugstorm\Core Keeper`, Linux `~/.config/unity3d/Pugstorm/Core Keeper`, Steam's Proton, Flatpak and Snap folders, the dedicated-server default, and the Steam library folders and last-used account read from Steam's own `libraryfolders.vdf` / `loginusers.vdf`). It lists what it found with the path, size, date and where it came from, plus the list of every place it looked. Nothing is imported until you pick a world; the file is **copied**, never moved, and a slot that is in use is never overwritten. You can also point it at a folder or upload a file.

In a container the host's Steam folders are not visible. Mount the save folder read-only and the finder looks there too:

```yaml
    volumes:
      - /path/to/Pugstorm/Core\ Keeper/Steam/<id>/worlds:/import:ro
```

The paths for Proton, Flatpak, Snap and Steam Cloud are educated guesses from how those layouts work, not something I verified on every setup. If your saves are elsewhere, use the folder box or upload.

### Telling friends how to connect (Direct mode)

For an IP + port server the Overview page has a **Connection details** card: this computer's addresses (home network first, then VPN, plus the computer name), the port and the password, each with a Copy button, and **Copy message for a friend**. If there is more than one address, pick one; it is remembered. **Test** asks the server from this computer and says whether it answered. It only tests addresses on this computer or your local network.

The address is detected from the computer's network interfaces, skipping container and virtual ones. In a Docker bridge network the container only sees its own address, so set `ADVERTISE_HOST` to the host's address. Rootless Podman with `pasta` (the Fedora default) shows the host's real address, so detection works there. A router reservation keeps a DHCP address from changing; the computer name is not guaranteed to work on every system.

### How the first run is tested

`journeys.yml` runs every step above against the built app on Linux and Windows (and checks the container image comes up empty) with stand-ins for SteamCMD and the game, and saves a screenshot of each step as a run artifact. `real-install.yml` repeats the download and start with the real SteamCMD and server weekly, because it depends on Valve's servers.

## 🪟🍎🐧 Running it on Windows, macOS or Linux

Pick the way that suits your system. Both run the same dashboard.

| | Docker (Desktop) | Native app |
| :--- | :--- | :--- |
| Windows | Docker Desktop with the WSL 2 backend | `CoreKeeper-Manager-windows-amd64.zip` |
| Linux | Docker or Podman | `CoreKeeper-Manager-linux-amd64.tar.gz` |
| macOS | Docker Desktop (see the caveats) | not possible: Core Keeper's dedicated server has no Mac build |

> [!NOTE]
> I could only test on Fedora with Podman. The Docker Desktop steps and the Windows app below are written from how those platforms work and **have not been run on Windows or macOS**; the code that is specific to Windows is compiled and unit-tested on Linux only. Please report what you find.

### Docker Desktop (Windows and macOS)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (on Windows, with the WSL 2 backend, which is the default) and start it.
2. Get the sources and start the dashboard image:
   ```bash
   git clone https://github.com/nidduzzi/core-keeper-dedicated-server.git
   cd core-keeper-dedicated-server
   git checkout alpine-ui
   docker compose up -d --build
   ```
3. Open <http://localhost:8080/ui/>. The login is `admin`; the password is printed once in the container log (`docker compose logs`) and kept in the data volume.
4. Create an instance. For *Direct Connect*, publish its port in `docker-compose.yml` (see the port notes above) and allow it in the Windows firewall when it asks; *Steam relay* instances need nothing.

Things to know on Docker Desktop:

- **Use named volumes on Windows and macOS.** Bind-mounting a folder from the Windows or Mac drive is slow and the container's user (uid 1000) often can't write to it. In `docker-compose.yml` replace the two bind mounts with `server-data:/server/data` and `server-game:/server/game`, and declare them under a top-level `volumes: {server-data: {}, server-game: {}}`. On Windows, a folder inside the WSL 2 filesystem (`\\wsl$\...`) also works.
- **Apple Silicon Macs:** the game server is an x86-64 program, so Docker runs it through emulation. Add `platform: linux/amd64` to the service. It may be slow and I have not tried it; an Intel Mac or a Linux/Windows PC is a safer host.
- **GPU rendering** (the optional build above) is for Linux hosts with a `/dev/dri` render node; on Docker Desktop the game uses the built-in software renderer, which is fine for a server.
- The panel is published on `127.0.0.1` only. Players connect to the game ports on your computer's address, not to the panel.

### Native app (Windows and Linux)

A single program with the dashboard built in, no Docker needed. Download the archive for your system from the project's *Releases* (built by `.github/workflows/release-native.yml` for version tags), check it against the `.sha256` file, unpack it and start `corekeeper-manager` (Windows: `corekeeper-manager.exe`).

- It opens the dashboard in your browser at <http://127.0.0.1:8080/ui/>. By default it only listens on this computer and has no login; to share the panel use `-bind 0.0.0.0` (a password is then generated and printed).
- On first start it downloads Valve's SteamCMD and then the game server (about 0.5 GB). Everything is kept in `steamcmd/`, `game/` and `data/` next to the program; delete the folder to uninstall.
- Windows warns about an unknown publisher (the program is not code-signed) and asks about the firewall. On Windows, instance sandboxes use junctions and hard links, so no administrator rights are needed.
- Linux needs the 32-bit libraries SteamCMD uses (Debian/Ubuntu `lib32gcc-s1`, Fedora `glibc.i686 libstdc++.i686`) and a display for the game's OpenGL context: a desktop session, or install `xvfb` and the manager uses it.
- Build it yourself: `cd ui && npm ci --ignore-scripts && npm run vendor`, then `sh scripts/embed-ui.sh && cd server && go build -o corekeeper-manager .` (set `GOOS=windows` for the `.exe`).
- Why no macOS build: the dedicated server is only published for Windows and Linux. Run the Docker image on a Mac instead.
- The data folders use the same layout, so a world should be movable between the two (copy `data/` to `server-data/` or back); I have not tried it.

### ARM (Raspberry Pi, Apple Silicon, Windows on ARM, cloud ARM servers)

Core Keeper's dedicated server (and SteamCMD) are **x86-64 only**; there is no ARM build, so a program that is itself built for ARM still cannot run the game. What that means in practice:

- **Windows on ARM:** the Windows app should work unchanged: Windows 11 on ARM runs x64 programs, including the game server and `steamcmd.exe`, through its built-in emulation. Untested.
- **Apple Silicon Macs:** Docker Desktop runs the x86-64 image through emulation (see above). Untested and probably slow.
- **ARM Linux (Raspberry Pi, Ampere, Graviton):** the images and the Linux app in this repository are **not supported** there; the image build stops at the 32-bit x86 libraries it needs. Running the game on ARM Linux means emulating x86-64 with [Box64](https://github.com/ptitSeb/box64), which needs a build tuned to the CPU (page size matters on the Raspberry Pi 5) and a different way to download the game files, because SteamCMD is a 32-bit x86 program. [`escaping/core-keeper-dedicated`](https://hub.docker.com/r/escaping/core-keeper-dedicated) ships Box64 variants for Raspberry Pi 3/4/5 and generic ARM64; use that image there. This fork's dashboard is not part of it.

## 🏢 Multi-Instance Setup & Networking

The system supports running multiple server instances concurrently:

1. **Creating Instances**: Go to the **Instances** tab in the Web Dashboard and click **"New Instance"**.
2. **Port Allocation**: When using Direct Connect mode, each instance must use a distinct port (recommended spacing of 10 ports, e.g., `27015`, `27025`, `27035`). Publish each instance's UDP port in `docker-compose.yml` (one line per port).
3. **SDR Multi-Instance**: Under SDR mode, each instance automatically generates its own independent **Game ID**. No port conflicts exist in SDR mode.
4. **Shared Mod Pool**: Mods are stored centrally in `server-data/shared_mods` and can be enabled/disabled per instance with a single click.

---

## 🎮 How Players Join

- **Steam SDR (Default & Recommended)**: Copy the **Game ID** from the Web Dashboard. In the Core Keeper game client, choose **Join Game** and paste the Game ID. Works behind NAT/firewalls without port forwarding.
- **Direct Connect**: Ensure UDP ports (e.g. `27015`) are open. Players join by entering `<Server-IP>:<Port>` and server password (if set).

---

## 📂 Directory & File Structure

```text
.
├── docker-compose.yml          # Container configuration
├── logo.png                    # Brand logo
├── server-data/                # Persistent user data (mounted to /server/data)
│   ├── instances.json          # Server instances registry
│   ├── manager_config.json     # Global web manager & proxy configuration
│   ├── shared_mods/            # Shared mod repository pool
│   └── instances/              # Isolated instance directories
│       └── <instance_id>/      # Instance-specific runtime files
│           ├── ServerConfig.json       # Game engine official config
│           ├── manager_config.json     # Instance manager config
│           ├── Admins.json             # Steam admin permissions
│           ├── PlayerBans.json         # Banned players list
│           ├── GameID.txt              # Generated Steam SDR Game ID
│           ├── worlds/                 # World saves (.world.gzip)
│           ├── mods/                   # Active mods symlinks for this instance
│           └── backups/                # Save rollbacks & backups
└── server-game/                # Core Keeper official binaries (mounted to /server/game)
```

---

## ⚡ Lightweight UI

A second, much lighter dashboard is served at **`/ui/`** (e.g. `http://localhost:8080/ui/`). It is plain HTML, hand-written CSS and ES modules on top of [Alpine.js](https://alpinejs.dev) (CSP build) and [i18next](https://www.i18next.com), installed from npm at build time with exact pins and copied into the image, so it works offline (see `ui/DEPENDENCIES.md`). It talks to the manager's JSON API. No bundler, no framework runtime beyond Alpine, roughly 200 KB with all seven languages.

- **Screens:** dashboard (controls with confirmations, Game ID with copy, SteamCMD update), instances (create, edit, restart, delete), config (network, proxy, Clash), worlds (create, rename, switch, import with progress, export, delete), mods (install, upload, toggle, update, delete, Mod.io key), admins, Discord (events, colours, variable chips, test), live console (WebSocket, 3000-line cap, pause/clear/download) and About.
- **Languages:** 中文, English, Español, Français, 日本語, 한국어, Русский via i18next (`ui/locales/*.json`, language and theme choices are stored in `ck_app_language` and `ck_theme_mode`). Strings that only exist in the new UI are available in English and Chinese for now and fall back to English elsewhere. Messages generated by the server itself (for example proxy and webhook test results) are still Chinese; the UI builds its own text from the structured fields instead.
- **Safer by design:** deletes (instances, worlds, mods) move data to a `.trash` or backup folder; saving one form never resets settings it does not show; secrets are masked with a reveal toggle; Steam IDs stay strings; log text is only ever inserted as text.
- **Locked down:** `/ui/` is served with a strict Content-Security-Policy (same origin only, no inline script or style, no eval) and the same login as the rest of the panel.
- **Installable:** it has a web app manifest, so browsers offer to install it, but only on `localhost` or over HTTPS. Plain `http://<lan-ip>:8080` just opens in a tab.
- **Tests:** `cd ui && npm ci --ignore-scripts && npm run vendor`, then run any `tests/*.mjs` (headless Chromium via `playwright-core`; see the usage line at the top of each file). CI runs all of them plus the dependency and locale checks.
- `/` redirects to `/ui/`. The Flutter UI is gone; the old `web/` sources are in git history.

## 🚚 Migrating an existing dedicated server

Point `server-data` at your old data folder (or copy it in): on first start, when there is no `instances.json` but saves or a `ServerConfig.json` exist, the manager imports them as one instance. World slot, world name, password, player limit, world info and admins carry over; your originals are copied, not moved. Set `NETWORK_MODE=direct` (and `PORT`) on the container if the old server used direct connect, otherwise it starts in Steam relay mode. The game files can be reused as `server-game` to skip the download (set `AUTO_UPDATE=false` to keep them as they are).

On SELinux hosts (Fedora, RHEL) with Podman, the bind mounts need the `:Z` label, and files you copy in *after* the container exists keep the wrong label, so the game fails with `Permission denied` on the world folder. Copy first, then recreate the container (`podman rm -f` and run it again, or `podman compose up -d --force-recreate`) so the labels are reapplied.

## 🔒 Security

- **Bind address:** `BIND_ADDR` defaults to `127.0.0.1` (local only). The Docker image sets `0.0.0.0` inside the container, and `docker-compose.yml` publishes the port on `127.0.0.1` only. To use the panel from your LAN, change the mapping to `"8080:8080"`.
- **Login:** HTTP Basic auth, user **`admin`**. Set `ADMIN_PASSWORD`, or leave it empty and a random password is generated on first start and stored in `<data>/.admin_password` (mode 0600, also printed in the container log once). With a loopback bind and no `ADMIN_PASSWORD`, login is off.
- **Use HTTPS if the panel is reachable beyond a trusted network.** Basic auth sends the password with every request; put the panel behind a TLS reverse proxy for anything but a home LAN.
- **Cross-site protection:** state-changing requests and WebSocket connections whose `Origin` doesn't match the panel's host are rejected.
- **Recovering deleted data:** deleted instances and worlds are in `<data>/.trash/` (instances) and `<data>/instances/<id>/.trash/` (world files). Move the folder back and restart the manager. The trash is never emptied automatically.
- **Container user:** runs as `steam` (UID/GID 1000 by default; override with `--build-arg UID=… --build-arg GID=…`). Bind-mounted `server-data` / `server-game` must be owned by that UID, or use named volumes. Rootless Podman: `--userns=keep-id`.

## 📦 Image variants & size

A single `Dockerfile` builds two images, chosen with the `VARIANT` build arg:

| Variant | Build | Contents | Size |
| :--- | :--- | :--- | :--- |
| `headless` (default) | `docker build -t core-keeper .` | Game server only, configured by environment variables (`NETWORK_MODE`, `WORLD_INDEX`, `WORLD_NAME`, `PORT`, `SERVER_PASSWORD`, `GAME_ID`, `MAX_PLAYERS`, `AUTO_UPDATE`) | ~320 MB |
| `gui` | `docker build -t core-keeper-gui --build-arg VARIANT=gui .` (or `docker compose up -d --build`) | Headless + Go manager + Alpine.js web dashboard | ~330 MB |

The game itself (~0.6 GB) is **not** in the image: SteamCMD downloads it into the `/server/game` volume on first start (set `AUTO_UPDATE=false` to skip updates once installed).

Why not smaller? Most of the image is Mesa's **llvmpipe** software renderer (LLVM alone is ~112 MB). The game requires OpenGL 4.5 even in `-batchmode`, and on a headless host only llvmpipe provides it — I tested an image without it and the server exits with *"Unable to find a supported OpenGL Core profile"*. Everything else is already stripped (no curl/wget/audio/GLU/locales, docs removed, single layer for apt, `tini` as PID 1).

**Startup time.** The very first start takes about 2 minutes because Mesa's software renderer compiles the game's shaders. The compiled shaders are cached in `<data>/.cache/mesa` (~2 MB, `MESA_SHADER_CACHE_DIR`), so later starts take ~20 seconds — keep the data volume between runs. (Measured with the real game files: 129 s first start, 18 s second start.) A GPU is optional, see below.

**Optional GPU rendering.** The game needs an OpenGL 4.5 context even as a server; by default Mesa's software renderer provides it. If the host has a GPU you can build a variant that renders on it through [VirtualGL](https://virtualgl.org)'s EGL backend:

```bash
docker build -t core-keeper-gui --build-arg VARIANT=gui --build-arg GPU=true .   # +15 MB (332 -> 347 MB)
docker run ... --device /dev/dri/renderD128 core-keeper-gui                       # pass the render node
```

It switches on automatically when a render node is present and picks the first real GPU (never a software renderer); `USE_GPU=off` forces software, `USE_GPU=on` warns if it can't be used, and `VGL_DEVICE=egl0` picks a device by hand. On a rootless-Podman Intel iGPU it cut a cold start from ~129 s to ~22 s (once the shader cache is warm both take ~20 s) and the log shows `Renderer: Mesa Intel(R) Graphics`. Idle CPU is low either way (about 5% of one core measured with software rendering), so this mostly helps first starts. Tested with an Intel iGPU only; NVIDIA needs the NVIDIA container toolkit and has not been tried. VirtualGL is pinned by version and sha256 in the `Dockerfile` (Dependabot can't track it).

## ⚙️ Container Environment Variables

Since this manager natively supports multi-instance management, all instance configurations (worlds, difficulty, game ports, passwords, player limits, admins, and mods) as well as proxy and Mod.io configurations are managed visually inside the **Web Dashboard**.

Only the Web service settings can be optionally overridden:

| Variable | Default | Description |
| :--- | :--- | :--- |
| **`WEB_PORT`** | `8080` | Port for the Web management dashboard |
| **`BIND_ADDR`** | `127.0.0.1` (`0.0.0.0` in the Docker image) | Address the dashboard listens on |
| **`CK_IMPORT_DIR`** | `/import` | Extra folder the "Find my saves" finder reads (mount saves there, read-only) |
| **`ADVERTISE_HOST`** | *(detected)* | Address shown to friends in Connection details (IP or name). Needed in a Docker bridge network; otherwise optional |
| **`ADMIN_PASSWORD`** | *(generated)* | Password for user `admin`. Required-by-default on non-loopback binds; empty = generated and saved to `<data>/.admin_password` |

---

## 🙏 Credits

Original project, design, web dashboard and Docker image: **[libzonda](https://github.com/libzonda/core-keeper-dedicated-server)**. This fork only adds the security, recoverability and packaging changes listed at the top. Core Keeper is a game by Pugstorm; the dedicated server is downloaded from Steam (app 1963720) at runtime.

## 📄 License

This fork is, like the original, licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE).
