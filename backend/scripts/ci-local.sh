#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export DB_USERNAME=roomforus_ci
export DB_PASSWORD="$(openssl rand -hex 24)"
export JWT_SECRET="$(openssl rand -hex 32)"

container="$(docker run --detach --rm --publish 127.0.0.1::5432 \
  --env POSTGRES_USER="$DB_USERNAME" --env POSTGRES_PASSWORD="$DB_PASSWORD" \
  --env POSTGRES_DB=roomforus_ci postgres:16)"
trap 'docker stop "$container" >/dev/null' EXIT

for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U "$DB_USERNAME" -d roomforus_ci >/dev/null; then
    port="$(docker inspect --format '{{(index (index .NetworkSettings.Ports "5432/tcp") 0).HostPort}}' "$container")"
    export DB_URL="jdbc:postgresql://127.0.0.1:$port/roomforus_ci"
    bash ./mvnw -B -Dspring.profiles.active=ci verify
    exit 0
  fi
  sleep 1
done

docker logs "$container" >&2
exit 1
