#!/bin/sh
# Copy the dashboard (including the checked vendor files) into server/webui so `go build` embeds it
# in the binary. Run `cd ui && npm ci --ignore-scripts && npm run vendor` first.
set -eu
cd "$(dirname "$0")/.."
ls ui/vendor/* >/dev/null 2>&1 || { echo "ui/vendor is empty: run 'npm ci --ignore-scripts && npm run vendor' in ui/ first" >&2; exit 1; }
rm -rf server/webui
mkdir -p server/webui
touch server/webui/.gitkeep
cp ui/index.html ui/icon.svg ui/manifest.webmanifest server/webui/
cp -R ui/css ui/js ui/locales ui/views ui/vendor server/webui/
echo "embedded $(find server/webui -type f ! -name .gitkeep | wc -l) files from ui/"
