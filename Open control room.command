#!/bin/zsh
# Double-click to open your live control room.
cd "$(dirname "$0")/control-room"
if ! curl -s -o /dev/null http://127.0.0.1:8787/index.html; then
  nohup python3 -m http.server 8787 --bind 127.0.0.1 >/dev/null 2>&1 &
  sleep 1
fi
open "http://127.0.0.1:8787/index.html#training"
