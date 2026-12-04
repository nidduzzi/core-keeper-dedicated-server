Core Keeper Server Manager (native)
===================================

1. Start the program:
   - Windows: double-click corekeeper-manager.exe
   - Linux:   ./corekeeper-manager
2. Your browser opens the dashboard at http://127.0.0.1:8080/ui/ (it is only reachable from this
   computer by default). Create an instance and start it.
3. On first start the manager downloads Valve's SteamCMD and then the game server (about 0.5 GB)
   into the folders next to this program: steamcmd/, game/ and data/ (your worlds and settings).
   Everything lives in this one folder; delete it to uninstall.

Linux needs 32-bit runtime libraries for SteamCMD (Debian/Ubuntu: lib32gcc-s1, Fedora: glibc.i686
libstdc++.i686) and a display for the game's OpenGL context (a desktop session, or Xvfb: install
xvfb and the manager uses it automatically).

Windows will warn that the program is from an unknown publisher (it is not code-signed) and the
firewall will ask whether to allow it; players need UDP access to the port of a direct-connect
instance (27015 by default). Steam relay instances need no open port.

Options (run with -h for all): -port 8080, -bind 127.0.0.1, -admin-password, -open=false.
To let other computers reach the dashboard, use -bind 0.0.0.0 (a password is then required and is
printed on first start).

macOS: Core Keeper's dedicated server has no Mac build. Use the Docker image instead.

Source and docs: see the README of the repository this was built from.
