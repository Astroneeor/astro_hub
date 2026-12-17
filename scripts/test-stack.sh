#!/usr/bin/env bash
# A throwaway Supabase for tests: real Postgres, GoTrue, PostgREST and Storage, plus Mailpit to catch emails.
#   test-stack.sh up <station-test-name> <env-file>   start, migrate (twice), write connection details to env-file
#   test-stack.sh down <station-test-name>            remove everything it made
# Nothing is published except Mailpit's inbox on 127.0.0.1 when PUBLISH_MAIL=1. Every secret is random.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CMD=${1:?up or down}; N=${2:?name}
[[ $N =~ ^station-test-[a-z0-9]+$ ]] || { echo "name must look like station-test-abc123" >&2; exit 2; }
PARTS=(app mail storage rest auth db)

down() { for p in "${PARTS[@]}"; do docker rm -fv "$N-$p" >/dev/null 2>&1 || true; done; docker network rm "$N" >/dev/null 2>&1 || true; }
if [ "$CMD" = down ]; then down; exit 0; fi

ENV_FILE=${3:?env file}
trap 'echo "test stack failed to start" >&2; for p in storage rest auth; do docker logs --tail 8 "$N-$p" 2>&1 | cut -c1-300 >&2 || true; done; down' ERR

PW=$(openssl rand -hex 16); JWT=$(openssl rand -hex 32)
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # role -> a long-lived API token signed with this stack's own secret
  local h p; h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64); p=$(printf '{"role":"%s","iss":"supabase","iat":1700000000,"exp":4100000000}' "$1" | b64)
  printf '%s.%s.%s' "$h" "$p" "$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWT" -binary | b64)"
}
ANON=$(jwt anon); SERVICE=$(jwt service_role)
sql() { docker exec -i "$N-db" psql -U "$1" -d postgres -X -q -v ON_ERROR_STOP=1 "${@:2}"; }
wait_for() { for _ in $(seq 1 120); do if "$@" >/dev/null 2>&1; then return 0; fi; sleep 0.5; done; echo "timed out: $*" >&2; return 1; }

docker network create "$N" >/dev/null
docker run -d --name "$N-db" --network "$N" -e POSTGRES_PASSWORD="$PW" supabase/postgres:17.6.1.136 >/dev/null
ready=0; for _ in $(seq 1 120); do # the image restarts once while it sets itself up
  if sql supabase_admin -c "select 1 from pg_roles where rolname='supabase_storage_admin'" 2>/dev/null | grep -q 1; then ready=$((ready+1)); else ready=0; fi
  [ $ready -ge 4 ] && break; sleep 0.7
done; [ $ready -ge 4 ]
for r in supabase_auth_admin supabase_storage_admin authenticator; do sql supabase_admin -c "alter role $r password '$PW'"; done

mailport=(); [ "${PUBLISH_MAIL:-0}" = 1 ] && mailport=(-p 127.0.0.1::8025)
docker run -d --name "$N-mail" --network "$N" "${mailport[@]}" axllent/mailpit:v1.30 >/dev/null

auth_env=(-e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL="${PUBLIC_URL:-http://localhost}/auth/v1"
  -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$PW@$N-db:5432/postgres"
  -e GOTRUE_SITE_URL="${PUBLIC_URL:-http://localhost}" -e GOTRUE_JWT_SECRET="$JWT" -e GOTRUE_JWT_EXP="${JWT_EXP:-3600}" -e GOTRUE_JWT_AUD=authenticated
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_DISABLE_SIGNUP=false
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=false -e GOTRUE_PASSWORD_MIN_LENGTH=10
  -e GOTRUE_SMTP_HOST="$N-mail" -e GOTRUE_SMTP_PORT=1025 -e GOTRUE_SMTP_ADMIN_EMAIL=auth@station.test -e GOTRUE_SMTP_SENDER_NAME=Station
  -e GOTRUE_SMTP_MAX_FREQUENCY=1s -e GOTRUE_RATE_LIMIT_EMAIL_SENT=10000
  -e GOTRUE_MAILER_TEMPLATES_CONFIRMATION="http://$N-app:8080/email/confirm.html" -e GOTRUE_MAILER_TEMPLATES_RECOVERY="http://$N-app:8080/email/recovery.html"
  -e GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true -e GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/hook_before_user_created)
docker run -d --name "$N-auth" --network "$N" "${auth_env[@]}" supabase/gotrue:v2.199.0 >/dev/null
docker run -d --name "$N-storage" --network "$N" -e ANON_KEY="$ANON" -e SERVICE_KEY="$SERVICE" -e POSTGREST_URL="http://$N-rest:3000" -e AUTH_JWT_SECRET="$JWT" \
  -e DATABASE_URL="postgres://supabase_storage_admin:$PW@$N-db:5432/postgres" -e FILE_SIZE_LIMIT=52428800 -e STORAGE_BACKEND=file \
  -e GLOBAL_S3_BUCKET=stub -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage -e TENANT_ID=stub -e REGION=stub -e ENABLE_IMAGE_TRANSFORMATION=false \
  supabase/storage-api:v1.98.7 >/dev/null
wait_for docker exec "$N-storage" wget -q --spider http://127.0.0.1:5000/status
wait_for docker exec "$N-auth" wget -q --spider http://127.0.0.1:9999/health
for _ in 1 2; do for m in "$ROOT"/supabase/migrations/*.sql; do sql postgres < "$m"; done; done
docker run -d --name "$N-rest" --network "$N" -e PGRST_DB_URI="postgres://authenticator:$PW@$N-db:5432/postgres" -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$JWT" postgrest/postgrest:v14.18 >/dev/null

umask 077
cat > "$ENV_FILE" <<V
STACK=$N
AUTH_URL=http://$N-auth:9999
REST_URL=http://$N-rest:3000
STORAGE_URL=http://$N-storage:5000
MAIL_URL=http://$N-mail:8025
DB_URL=postgres://postgres:$PW@$N-db:5432/postgres
TEST_JWT_SECRET=$JWT
TEST_SERVICE_TOKEN=$SERVICE
TEST_ANON_TOKEN=$ANON
V
trap - ERR
