#!/bin/sh
# Puts the native programs for macOS and Linux, their WebAssembly twin and the web player into the npm package: npm/build.sh && npm pack ./npm
# Run it on a Mac with Apple silicon. It needs what scripts/build-wasm.mjs needs.
set -eu
cd "$(dirname "$0")/.."
node scripts/build-wasm.mjs player cli
node scripts/build-web.mjs
# The commands carry the player inside them for `bloodcast bundle`, so build them again now that it is fresh.
node scripts/build-wasm.mjs cli
mkdir -p npm/bin npm/web
blood build cli --release -o npm/bin/bloodcast-darwin-arm64
scripts/build-linux.sh npm/bin
install -m 644 dist/bloodcast-cli.wasm npm/bin/
install -m 644 dist/blood-cast.min.js dist/bloodcast.wasm npm/web/
install -m 644 README.md LICENSE THIRD_PARTY.md npm/
mkdir -p npm/licenses
install -m 644 licenses/*.txt npm/licenses/
# Nothing that is published may name the computer it was built on.
if grep -rlaE '/Users/|/home/' npm/bin npm/web; then echo "these files name a home folder" >&2; exit 1; fi
