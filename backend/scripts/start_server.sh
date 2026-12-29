#!/bin/sh
# Perintah start di Railway. Paket gratisnya tidak punya langkah sebelum deploy, jadi migrasi jalan di sini.
set -e
alembic upgrade head
exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
