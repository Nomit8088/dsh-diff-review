#!/bin/bash
# Build wrapper — delegates to the cross-platform Node build script.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
node scripts/build.mjs
