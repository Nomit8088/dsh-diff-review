#!/bin/bash
# Build @dsh-external/dsh-diff-review.
#
# Self-contained build (no DSH source checkout required):
#   1. npm install  devDependencies on first build
#   2. tsc  compiles the host half  src/index.ts  ->  lib/index.js (+ lib/types)
#   3. tsdown bundles the browser half  src/client/*  ->  lib/client.js
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -x node_modules/.bin/tsc ] || [ ! -x node_modules/.bin/tsdown ]; then
  echo "=== Installing dev dependencies (npm) ==="
  npm install --legacy-peer-deps --no-audit --no-fund
fi

echo "=== Compiling host (tsc) ==="
node_modules/.bin/tsc -p tsconfig.json

echo "=== Bundling client (tsdown) ==="
node_modules/.bin/tsdown -c tsdown.config.ts

echo "=== Build complete ==="
ls -la lib
