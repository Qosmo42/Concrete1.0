#!/usr/bin/env bash
# One command (bash / Git Bash / CloudShell):  ./run.sh   (any run.py flags pass straight through)
set -euo pipefail
cd "$(dirname "$0")"
if [ -x .venv/Scripts/python.exe ]; then PY=.venv/Scripts/python.exe
elif [ -x .venv/bin/python ]; then PY=.venv/bin/python
else python3 -m venv .venv 2>/dev/null || python -m venv .venv
     if [ -x .venv/Scripts/python.exe ]; then PY=.venv/Scripts/python.exe; else PY=.venv/bin/python; fi
fi
"$PY" -m pip install -q --disable-pip-version-check -r requirements.txt
"$PY" run.py "$@"
