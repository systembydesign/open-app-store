#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
name=open-app-store-dev
case "${1:-}" in
  up)
    podman build -t open-app-store-dev -f dev-container/Containerfile dev-container
    podman run --name "$name" --rm -d --env-file dev-container/emulator.env \
      -p 127.0.0.1:23000:23000 -p 127.0.0.1:24000:24000 \
      -p 127.0.0.1:24400:24400 -p 127.0.0.1:24500:24500 \
      -p 127.0.0.1:28080:28080 -p 127.0.0.1:29150:29150 \
      -p 127.0.0.1:29099:29099 -p 127.0.0.1:29199:29199 \
      -v "$(pwd):/workspace" -v open-app-store-node-modules:/workspace/node_modules \
      -v open-app-store-next:/workspace/.next \
      -v open-app-store-emulator-cache:/root/.cache/firebase/emulators open-app-store-dev
    echo "Follow startup with: ./dev-container/dev.sh logs"
    ;;
  logs) podman logs -f "$name" ;;
  shell) podman exec -it "$name" sh ;;
  down) podman stop "$name" ;;
  *) echo "Usage: $0 {up|logs|shell|down}" >&2; exit 2 ;;
esac
