#!/usr/bin/env bash
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python_ready() {
  command -v python3 >/dev/null 2>&1 &&
    python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))'
}
if ! python_ready; then
  case " $* " in
    *' --check '*|*' --help '*|*' -h '*) echo 'MISSING: Python 3.10+' >&2; exit 1 ;;
  esac
  as_admin() {
    if [[ $EUID == 0 ]]; then "$@"; else sudo -n "$@"; fi
  }
  if command -v brew >/dev/null 2>&1; then brew install python >&2
  elif command -v apt-get >/dev/null 2>&1; then
    as_admin apt-get update >&2
    as_admin apt-get install -y python3 python3-venv >&2
  elif command -v dnf >/dev/null 2>&1; then as_admin dnf install -y python3 python3-pip >&2
  else echo '缺少 Python 3.10+，未找到 Homebrew、apt 或 dnf。' >&2; exit 1; fi
  python_ready || { echo '安装后 python3 仍低于 3.10，请检查 PATH 或系统软件源。' >&2; exit 1; }
fi
exec python3 "$SKILL_DIR/scripts/setup.py" "$@"
