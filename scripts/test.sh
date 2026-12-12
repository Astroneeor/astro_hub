#!/usr/bin/env bash
# Server tests, run in throwaway containers. Needs Docker, nothing else.
#   scripts/test.sh                 everything
#   scripts/test.sh static crypto   only tests/server/<name>_test.ts
# Tests that need a database get a throwaway one (scripts/test-stack.sh), removed at the end.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NEEDS_STACK=" db api auth_proxy "
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$ROOT/tests/server" && ls ./*_test.ts | sed 's|^\./||; s|_test\.ts$||'))

files=(); stack=0
for n in "${names[@]}"; do files+=("tests/server/${n}_test.ts"); [[ $NEEDS_STACK == *" $n "* ]] && stack=1; done

N="station-test-$(openssl rand -hex 5)"; TMP=$(mktemp -d); net=(--network none)
cleanup() { [ $stack = 1 ] && "$ROOT/scripts/test-stack.sh" down "$N"; rm -rf "$TMP"; }
trap cleanup EXIT; trap 'exit 130' INT TERM
if [ $stack = 1 ]; then
  "$ROOT/scripts/test-stack.sh" up "$N" "$TMP/env"
  net=(--network "$N" --env-file "$TMP/env" --name "$N-app")
fi
CACHE="$HOME/.cache/station-deno"; mkdir -p "$CACHE" # only holds the test-only Postgres client
docker run --rm "${net[@]}" --user "$(id -u):$(id -g)" -e DENO_DIR=/deno -v "$CACHE:/deno" -v "$ROOT:/app:ro" -w /app \
  denoland/deno:alpine-2.9.9 test --no-prompt --no-lock --allow-read --allow-write=/tmp --allow-env --allow-net --allow-sys "${files[@]}"
