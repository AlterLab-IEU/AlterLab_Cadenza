#!/bin/bash
# Cadenza: piano learning game, for macOS (double-click it in Finder) and Linux (run it in a terminal).
# Builds the game and serves the built copy at http://localhost:5230 in Chrome. The page does not reload when files in
# this folder change. Close this window, or press Ctrl+C, to stop it.
# `./start-cadenza.command dev` starts the dev server with hot reload instead: same address, same saved progress.
cd "$(dirname "$0")" || exit 1
unset NODE_ENV
URL=http://localhost:5230

stop() { echo; echo "$1"; [ -t 0 ] && read -r -p "Press Return to close."; exit 1; }
command -v node >/dev/null || stop "Cadenza needs Node 22.12 or later: https://nodejs.org"
command -v pnpm >/dev/null || stop "Cadenza needs pnpm: https://pnpm.io/installation"

[ -d node_modules ] || pnpm install --frozen-lockfile || stop "The packages could not be installed."
node scripts/setup-assets.mjs

browser() {
  sleep 2
  if [ "$(uname)" = Darwin ]; then
    # Safari has no Web MIDI, so ask for Chrome or Edge before falling back to the default browser
    open -a "Google Chrome" "$URL" 2>/dev/null || open -a "Microsoft Edge" "$URL" 2>/dev/null || open "$URL"
  else
    xdg-open "$URL" >/dev/null 2>&1 || echo "Open $URL in Chrome."
  fi
}

if [ "$1" = dev ]; then
  browser &
  exec pnpm exec vite --host localhost --port 5230 --strictPort
fi

echo "Building Cadenza..."
if ! pnpm exec vite build; then
  [ -f dist/index.html ] || stop "Cadenza could not be built and there is no earlier build to start."
  echo "The build failed. Starting the last good build instead."
fi
browser &
pnpm exec vite preview --host localhost --port 5230 --strictPort ||
  stop "If the message above says port 5230 is in use, Cadenza is already running: the page that just opened is showing it."
