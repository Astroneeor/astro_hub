#!/usr/bin/env bash
# Server tests, run in throwaway containers. Needs Docker, nothing else.
#   scripts/test.sh                 everything
#   scripts/test.sh static crypto   only tests/server/<name>_test.ts
# Tests that need a database get a throwaway one (scripts/test-stack.sh), removed at the end.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NEEDS_STACK=" db api calendar feedback connections v1 mcp edits "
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

# The database and the file folder must not contain anything readable (phrases come from tests/server/api_test.ts).
if [[ " ${names[*]} " == *" api "* ]]; then
  docker exec "$N-db" pg_dumpall -U supabase_admin > "$TMP/dump.sql"
  docker cp -q "$N-storage:/var/lib/storage" "$TMP/files"
  grep -q 'COPY public.records' "$TMP/dump.sql" && [ "$(find "$TMP/files" -type f | wc -l)" -gt 0 ] || { echo "leak check: nothing to check" >&2; exit 1; }
  for phrase in zebra-lantern quietcollection private-filename; do
    for pad in "" x xx; do # the three ways base64 can line up
      enc=$(printf '%s%s' "$pad" "$phrase" | openssl base64 -A); pats=("$phrase" "${enc:4:12}")
      for p in "${pats[@]}"; do
        if grep -rqaF -- "$p" "$TMP/dump.sql" "$TMP/files"; then echo "LEAK: '$phrase' is readable in the database or files" >&2; exit 1; fi
      done
    done
  done
  echo "leak check: nothing readable in the database dump or file folder"
fi
