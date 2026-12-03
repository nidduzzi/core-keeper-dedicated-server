<div align="center">

<img src="./logo.png" alt="Core Keeper Server Manager Logo" width="120" height="120" />

# Core Keeper 专用服务端与 Web 管理器

[English](README.md) | 简体中文

![Core Keeper Dedicated Server](https://img.shields.io/badge/Core%20Keeper-Dedicated%20Server-orange?style=flat-square&logo=steam)
![Steam App ID](https://img.shields.io/badge/Steam%20AppID-1963720-blue?style=flat-square)
![Network Mode](https://img.shields.io/badge/Network%20Mode-Steam%20SDR%20%7C%20Direct-green?style=flat-square)
![Flutter Web](https://img.shields.io/badge/Web%20UI-Flutter%203.47%2B-02569B?style=flat-square&logo=flutter)
[![Docker Pulls](https://img.shields.io/docker/pulls/libzonda/core-keeper-dedicated-server?style=flat-square&logo=docker)](https://hub.docker.com/r/libzonda/core-keeper-dedicated-server)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker)
![License](https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square)

专为 **地心护核者 (Core Keeper)** 打造的高性能全功能 Docker 部署镜像。<br/>
原生集成 **多实例并发管理**、**Steam SDR 免公网穿透中继**、**直链联机** 以及基于 **Flutter Web** 的现代管理控制台。

> **Unofficial community fork** of [libzonda/core-keeper-dedicated-server](https://github.com/libzonda/core-keeper-dedicated-server) by libzonda (AGPL-3.0). Not affiliated with Pugstorm. See the main [README](README.md) for the fork's changes: localhost-only panel with login, recoverable deletes, non-root container, pinned dependencies.

<br />

[![控制台仪表盘](./screenshots/01_overview.png)](./screenshots/01_overview.png)

</div>

---

## 🌟 核心特性 (Features)

- 🖥️ **Web 完全可视化管理**：基于 Flutter Web 打造的现代化图形管理后台，全流程浏览器可视化操作，涵盖进程生命周期启停、毫秒级 WebSocket 实时日志流、参数调优与运行监控。
- 🏢 **多实例并发管理**：单容器内原生支持同时运行多个独立的游戏服务端实例，各实例拥有独立世界存档、端口分配、管理员名单与隔离运行沙盒，支持一键创建与平滑切换。
- 🚀 **SDR / 直链 双网络模式**：
  - **Steam SDR (默认推荐)**：原生集成官方数据报中继协议，启动自动提取 Game ID，玩家凭码秒连，**无需公网 IP 与路由器端口映射**。
  - **直链模式 (Direct Connect)**：支持自定义 IP、端口与进入密码，适配内网局域网或低延迟专用服务器。
- 🛡️ **网络代理配置与 Clash 接入**：内置 HTTP、SOCKS5 代理支持，并深度整合 Clash REST API 控制器。支持在线测速、切换代理节点，彻底解决国内服务器拉取 SteamCMD 更新、SDR 握手与外网模组下载慢的问题。
- 👑 **服务器管理员配置 (游戏内管理员)**：可视化维护游戏内特权管理员名单（`Admins.json`），自动校验 17 位 Steam64 ID，支持超级管理员（Superadmin）与协管员权限分级管理。
- 🌍 **多存档切换、导入与导出**：完整支持官方 0~29 号世界槽位。随时切换运行世界、在线重命名，支持单机世界存档一键上传导入以及在线打包导出备份（`.world.gzip`）。
- 🧩 **MOD 模组全能管理**：
  - **Steam 创意工坊**：直接粘贴工坊链接或工坊 ID 即可自动下载安装，**无需任何配置**。
  - **Mod.io 平台集成**：内置 Mod.io REST API 支持，在模组页配置全局 API Key 后，全实例均可直接解析链接/Slug 下载并支持全实例同步在线升级。
  - **本地上传**：支持直接上传本地 `.zip` 模组压缩包自动解压并补全清单部署。
- 🔔 **Discord Webhook 消息通知**：实例级内置 Discord Webhook 推送支持。实时推送服务端就绪、正常关服、异常崩溃（附带错误日志摘要）以及玩家加入/离开等事件。支持独立开关控制、Embed 卡片色彩与 Markdown 消息正文完全自定义，并提供一键测试与代理节点转发支持。
- 💻 **全平台桌面客户端 (Windows / macOS / Linux)**：官方提供全平台原生桌面图形化客户端，前往 GitHub Releases 即可一键下载使用。既可远程连接控制 NAS/云服务器上的 Docker 专服，也能在本地桌面开箱即用。

---

## 📸 界面预览 (Screenshots)

| 🖥️ 仪表盘总览 (Dashboard) | 🏢 多实例并发管理 (Instances) |
| :---: | :---: |
| [![仪表盘总览](./screenshots/01_overview.png)](./screenshots/01_overview.png) | [![多实例并发管理](./screenshots/02_instances.png)](./screenshots/02_instances.png) |

| 📜 实时日志流与控制台 (Logs & Console) | ⚙️ 实例配置与网络代理 (Config & Proxy) |
| :---: | :---: |
| [![实时日志流](./screenshots/03_log_track.png)](./screenshots/03_log_track.png) | [![实例配置与网络代理](./screenshots/04_server_config.png)](./screenshots/04_server_config.png) |

| 👑 游戏管理员维护 (Admins) | 🌍 世界存档管理与备份 (Worlds) |
| :---: | :---: |
| [![管理员维护](./screenshots/05_admins.png)](./screenshots/05_admins.png) | [![世界存档管理与备份](./screenshots/06_worlds.png)](./screenshots/06_worlds.png) |

| 🧩 模组全能管理 (Steam 工坊 & Mod.io) | 🔔 Discord Webhook 消息通知 |
| :---: | :---: |
| [![模组全能管理](./screenshots/07_mod_manager.png)](./screenshots/07_mod_manager.png) | [![Discord Webhook 消息通知](./screenshots/08_discord.png)](./screenshots/08_discord.png) |

---

## 🚀 快速开始 (Docker Compose)

### 1. docker-compose.yml

在项目目录中创建 `docker-compose.yml` 文件：

```yaml
services:
  core-keeper-server:
    image: libzonda/core-keeper-dedicated-server:latest
    # 或使用 GitHub Container Registry 镜像:
    # image: ghcr.io/libzonda/core-keeper-dedicated-server:latest
    container_name: core-keeper-server
    restart: unless-stopped
    ports:
      # Web 管理后台端口 (Web Dashboard)
      - "8080:8080"
      # 直链模式批量预留 UDP 端口段 (供多实例并发直链使用，如 27015, 27025, 27035...)
      # Steam SDR 模式通过官方中继连接，免端口映射；若仅用 SDR 可注释此段
      - "27015-27065:27015-27065/udp"
    environment:
      # Web 控制台服务端口 (可选，默认 8080)
      - WEB_PORT=8080
    volumes:
      # 持久化存储所有实例列表、独立存档、配置文件与共享模组
      - ./server-data:/server/data
      # 游戏服务端二进制文件 (SteamCMD 自动下载维护)
      - ./server-game:/server/game
```

> [!TIP]
> **无需在 `docker-compose.yml` 中配置任何游戏实例参数！**  
> 所有实例的名称、世界存档、种子、难度、人数上限、直链/SDR模式、监听端口、管理员与模组，均在 Web 可视化后台中按需创建和管理。若仅使用 **Steam SDR 模式**，甚至无需映射任何 UDP 端口段。

### 2. 启动容器

```bash
docker compose up -d
```

### 3. 访问 Web 控制台

在浏览器中打开 **`http://<服务器IP>:8080`** 即可进入后台管理各实例、查看日志与管理模组。

---

## 💻 原生桌面客户端下载 (Windows / macOS / Linux)

不想使用 Docker？官方提供内置 Go 服务端守护进程与 Flutter 图形化界面的原生桌面程序，直接前往 GitHub Releases 即可下载：

| 操作系统 | 软件包 | 支持架构 | 包含组件 |
|---|---|---|---|
| **Windows** | [`CoreKeeperManager-Windows-x64.zip`](https://github.com/libzonda/core-keeper-dedicated-server/releases/latest) | x64 (amd64) | Win32 原生客户端 + Go 守护程序 + `start-windows.bat` |
| **Linux** | [`CoreKeeperManager-Linux-x64.tar.gz`](https://github.com/libzonda/core-keeper-dedicated-server/releases/latest) | x64 (amd64) | GTK 原生客户端 + Go 守护程序 + `start-linux.sh` |
| **macOS** | [`CoreKeeperManager-macOS-Universal.zip`](https://github.com/libzonda/core-keeper-dedicated-server/releases/latest) | 通用二进制 (Apple M系列 & Intel) | `CoreKeeperManager.app` 应用包 + Universal Go 守护程序 + `start-macos.command` |

---

## 🏢 多实例配置与网络规划

系统支持单容器并发托管多个游戏世界与实例：

1. **创建实例**：在 Web 控制台左侧点击 **「实例管理」** ➔ **「创建实例」**。
2. **端口隔离**：若使用直链模式，每个实例需分配不同的游戏端口（如 `27015`、`27025`、`27035`），并确保该端口已包含在 `docker-compose.yml` 的 UDP 映射段内。
3. **SDR 多实例**：若使用 SDR 模式，每个实例独立生成独立的 **Game ID**，无需开放端口，亦不存在端口冲突。
4. **共享模组池**：所有模组统一保存在 `server-data/shared_mods`，可在各个实例中独立一键开启或关闭。

---

## 🎮 玩家如何加入游戏

- **Steam SDR 模式 (默认推荐)**：启动实例后，直接在 Web 控制台复制 **Game ID**。玩家在《地心护核者》客户端中点击 **「加入游戏」** ➔ 粘贴 Game ID 即可加入，大内网穿透秒连。
- **直链模式 (Direct Connect)**：需确保服务器防火墙开放了对应 UDP 端口。玩家在客户端输入 `<服务器IP>:<端口>` 及密码（若有）进行连接。

---

## 📂 文件与目录结构说明

```text
.
├── docker-compose.yml          # Docker Compose 编排文件
├── logo.png                    # 项目标志图
├── server-data/                # 宿主机持久化数据目录 (挂载至 /server/data)
│   ├── instances.json          # 所有实例元数据与活跃实例注册表
│   ├── manager_config.json     # 全局配置与代理设置 (含 Mod.io API Key)
│   ├── shared_mods/            # 全局共享模组文件池
│   └── instances/              # 独立实例数据目录
│       └── <instance_id>/      # 专属实例运行时目录
│           ├── ServerConfig.json       # 官方游戏服务端配置
│           ├── manager_config.json     # 实例特定配置
│           ├── Admins.json             # 管理员名单 (Steam64 ID)
│           ├── PlayerBans.json         # 玩家封禁名单
│           ├── GameID.txt              # 当前运行生成的 SDR Game ID
│           ├── worlds/                 # 该实例的世界存档 (.world.gzip)
│           ├── mods/                   # 实例启用的模组软链接目录
│           └── backups/                # 历史备份与回滚目录
└── server-game/                # Core Keeper 服务端程序文件 (挂载至 /server/game)
```

---

## ⚙️ 容器运行环境变量

由于本项目采用原生多实例架构，所有游戏实例参数（世界存档、难度模式、端口、密码、人数上限、管理员、模组等）以及网络代理配置、Mod.io 授权均在 **Web 控制台** 中直观配置。

`docker-compose.yml` 仅支持按需覆盖以下容器服务端口：

| 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| **`WEB_PORT`** | `8080` | Web 管理后台访问端口 |

---

## 📄 开源许可证 (License)

本项目基于 [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE) 开源。

