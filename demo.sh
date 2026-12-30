#!/usr/bin/env bash
# FCON on this computer with made-up runs: http://localhost:4680. Ctrl+C stops it. The database lives in a container of its own.
set -euo pipefail
cd "$(dirname "$0")"
podman container exists fcon-demo-db || podman create --name fcon-demo-db -e POSTGRES_PASSWORD=fcon -e POSTGRES_DB=fcon -p 127.0.0.1:5544:5432 "${FCON_POSTGRES_IMAGE:-docker.io/library/postgres:16}" >/dev/null
podman start fcon-demo-db >/dev/null
until podman exec fcon-demo-db pg_isready -h 127.0.0.1 -U postgres -d fcon -q; do sleep 0.3; done
FCON_DEMO=1 FCON_DATABASE=postgres://postgres:fcon@127.0.0.1:5544/fcon exec node dist/src/server/main.js
