#!/bin/sh
# All data lives on ONE persistent disk mounted at /data:
#   /data/database  -> the SQLite file + its automatic backups
#   /data/uploads   -> files sent by users
# The app expects them at /app/database and /app/uploads, so we link them.
set -e
mkdir -p /data/database /data/uploads
for d in database uploads; do
  if [ ! -L "/app/$d" ]; then rm -rf "/app/$d"; ln -s "/data/$d" "/app/$d"; fi
done

# One process on purpose: live messages are pushed instantly inside one process,
# and SQLite prefers a single writer. Many threads, because every open tab keeps one
# live connection (messages, calls, AI answers).
exec gunicorn deploy.wsgi:app \
  --bind 0.0.0.0:8000 \
  --workers 1 --worker-class gthread --threads "${GUNICORN_THREADS:-64}" \
  --timeout 120 --graceful-timeout 30 --keep-alive 75 \
  --access-logfile - --error-logfile -
