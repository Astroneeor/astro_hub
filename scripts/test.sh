#!/usr/bin/env bash
# Server tests, run in throwaway containers. Needs Docker, nothing else.
#   scripts/test.sh                 everything
#   scripts/test.sh static crypto   only tests/server/<name>_test.ts
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DENO_IMAGE="denoland/deno:alpine-2.9.9"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$ROOT/tests/server" && ls ./*_test.ts | sed 's|^\./||; s|_test\.ts$||'))

files=(); for n in "${names[@]}"; do files+=("tests/server/${n}_test.ts"); done
docker run --rm --network none -v "$ROOT:/app:ro" -w /app "$DENO_IMAGE" \
  test --no-prompt --allow-read=/app,/tmp --allow-write=/tmp --allow-env --allow-net "${files[@]}"
