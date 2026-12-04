#!/bin/sh
set -eu
# Next.js reads these files automatically. Do not let a host's cloud configuration
# enter this deliberately emulator-only environment.
for file in .env .env.local .env.development .env.development.local; do
  if [ -e "$file" ]; then
    echo "Remove or temporarily rename $file before starting the container." >&2
    exit 1
  fi
done
lock_hash=$(sha256sum package-lock.json | cut -d ' ' -f 1)
if [ ! -f node_modules/.container-lock-hash ] || [ "$(cat node_modules/.container-lock-hash)" != "$lock_hash" ]; then
  npm ci
  printf '%s\n' "$lock_hash" > node_modules/.container-lock-hash
fi
firebase emulators:start --project demo-open-app-store --config firebase/firebase.dev-container.json &
emulators=$!
trap 'kill "$emulators" 2>/dev/null || true' EXIT INT TERM
npm run dev -- --hostname 0.0.0.0 --port 23000 &
app=$!
# Either process exiting makes the container stop, rather than silently running
# the app without its emulators.
while kill -0 "$emulators" 2>/dev/null && kill -0 "$app" 2>/dev/null; do sleep 2; done
kill "$app" 2>/dev/null || true
wait "$emulators" || true
exit 1
