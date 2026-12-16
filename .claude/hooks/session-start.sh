#!/bin/bash
# SessionStart hook untuk Claude Code cloud session.
#
# Hanya aktif kalau CLAUDE_CODE_REMOTE=true. Menyalakan PostgreSQL + Redis,
# memasang dependency Python/npm kalau file dependency berubah sejak install
# terakhir yang sukses, lalu menjalankan `alembic upgrade head`.
#
# Tidak pernah menggagalkan sesi: langkah yang gagal hanya dicatat sebagai WARN
# (detail di log), dan script selalu exit 0.
set -u

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
LOG_FILE="${TMPDIR:-/tmp}/insightsphere-session-start.log"
: > "$LOG_FILE" 2>/dev/null || LOG_FILE=/dev/null
HASH_NAME=.insightsphere-session-start.sha256

step() {
  local label="$1"
  shift
  if ("$@") >>"$LOG_FILE" 2>&1; then
    echo "[session-start] ok: $label"
  else
    echo "[session-start] WARN: $label gagal (lihat $LOG_FILE)"
  fi
}

wait_until() {
  local attempt
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    "$@" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

start_postgres() {
  pg_isready -q && return 0
  service postgresql start || return 1
  wait_until pg_isready -q
}

start_redis() {
  redis-cli ping && return 0
  service redis-server start || return 1
  wait_until redis-cli ping
}

# Hash disimpan di site-packages: kalau container baru tanpa paket, hash ikut hilang.
install_python_deps() {
  local purelib hashes
  purelib="$(python3 -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')" || return 1
  hashes="$purelib/$HASH_NAME"
  cd "$PROJECT_DIR" || return 1
  if sha256sum --check --status "$hashes" 2>/dev/null; then
    echo "python deps unchanged, skip install"
    return 0
  fi
  rm -f "$hashes"
  (cd backend && python3 -m pip install -r requirements.txt -r requirements-dev.txt -c constraints.txt) || return 1
  sha256sum .claude/hooks/session-start.sh backend/requirements.txt backend/requirements-dev.txt \
    backend/constraints.txt > "$hashes" || rm -f "$hashes"
}

# Hash disimpan di node_modules: hilang bersama paketnya.
install_frontend_deps() {
  local hashes=node_modules/$HASH_NAME
  cd "$PROJECT_DIR/frontend" || return 1
  if sha256sum --check --status "$hashes" 2>/dev/null; then
    echo "frontend deps unchanged, skip npm ci"
    return 0
  fi
  rm -f "$hashes"
  npm ci --no-audit --no-fund || return 1
  sha256sum ../.claude/hooks/session-start.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
}

run_migrations() {
  cd "$PROJECT_DIR/backend" && alembic upgrade head
}

step "PostgreSQL" start_postgres
step "Redis" start_redis
step "dependency Python" install_python_deps
step "alembic upgrade head" run_migrations
step "dependency frontend" install_frontend_deps

exit 0
