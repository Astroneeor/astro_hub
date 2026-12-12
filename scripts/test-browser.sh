#!/usr/bin/env bash
# Browser tests. Needs Node, Docker and a Chromium in ~/.cache/ms-playwright (or CHROME_PATH).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../tests/browser"
[ -d node_modules ] || npm ci --silent
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(ls ./*.test.mjs | sed 's|^\./||; s|\.test\.mjs$||'))
node --test --test-concurrency=1 "${names[@]/%/.test.mjs}"
