#!/usr/bin/env bash
# Saves Station's Turnstile and Google keys. Secrets are typed hidden and never printed.
#   deploy/set-secrets.sh turnstile | google
set -euo pipefail
DB="$HOME/docker-stacks/stacks/supabase-station"; APP="$HOME/docker-stacks/stacks/station"
clean() { tr -d '[:space:]'; }
put() { # file NAME, value on stdin (so it never shows up in a process list)
  V="$(cat)" python3 - "$1" "$2" <<'PY'
import os, re, sys
path, name = sys.argv[1:]; value = os.environ["V"]
lines = open(path).read().rstrip("\n").split("\n")
at = [i for i, l in enumerate(lines) if re.match(rf"{name}=", l)]
if at: lines[at[0]] = f"{name}={value}"
else: lines.append(f"{name}={value}")
open(path, "w").write("\n".join(lines) + "\n")
PY
}
case "${1:-}" in
  turnstile)
    read -rp  "Turnstile SITE key (starts 0x4...): " A; read -rsp "Turnstile SECRET key (hidden):     " B; echo
    A=$(printf %s "$A" | clean); B=$(printf %s "$B" | clean)
    [[ $A =~ ^[A-Za-z0-9_-]{10,}$ && $B =~ ^[A-Za-z0-9_-]{10,}$ && $A != "$B" ]] || { echo "Those keys look wrong. Nothing saved."; exit 1; }
    printf %s "$B" | put "$DB/.env" TURNSTILE_SECRET; printf true | put "$DB/.env" TURNSTILE_ENABLED
    printf %s "$A" | put "$APP/.env" TURNSTILE_SITE_KEY ;;
  google)
    read -rp  "Google client ID (ends .apps.googleusercontent.com): " A; read -rsp "Google client secret (hidden): " B; echo
    A=$(printf %s "$A" | clean); B=$(printf %s "$B" | clean)
    [[ $A =~ ^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$ && $B =~ ^[A-Za-z0-9_-]{10,}$ ]] || { echo "Those values look wrong. Nothing saved."; exit 1; }
    printf %s "$A" | put "$DB/.env" GOOGLE_CLIENT_ID; printf %s "$B" | put "$DB/.env" GOOGLE_SECRET; printf true | put "$DB/.env" GOOGLE_ENABLED
    printf true | put "$APP/.env" GOOGLE_ENABLED ;;
  *) echo "usage: $0 turnstile | google"; exit 2 ;;
esac
unset A B
(cd "$DB" && docker compose up -d auth >/dev/null 2>&1) && (cd "$APP" && docker compose up -d >/dev/null 2>&1) || { echo "Saved, but a restart failed. Check: docker ps | grep station"; exit 1; }
echo "Saved, and Station restarted."
