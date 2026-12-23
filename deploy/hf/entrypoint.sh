#!/bin/sh
# 1) get the data back  2) start the app + the sync loop  3) on stop, upload one last time.
set -e
python -m deploy.hf.sync restore      # fails loudly rather than starting with an empty database
python -m deploy.hf.ensure_admin      # first super admin from the Space secrets (only if missing)

python -m deploy.hf.sync loop &
SYNC_PID=$!

gunicorn deploy.wsgi:app \
  --bind 0.0.0.0:7860 \
  --workers 1 --worker-class gthread --threads "${GUNICORN_THREADS:-64}" \
  --timeout 120 --graceful-timeout 20 --keep-alive 75 \
  --access-logfile - --error-logfile - &
APP_PID=$!

stop() {
  kill -TERM "$APP_PID" 2>/dev/null || true
  wait "$APP_PID" 2>/dev/null || true
  kill -TERM "$SYNC_PID" 2>/dev/null || true   # the loop uploads once more, then exits
  wait "$SYNC_PID" 2>/dev/null || true
  exit 0
}
trap stop TERM INT

# If the app dies, stop everything so the Space restarts cleanly.
wait "$APP_PID" || true
stop
