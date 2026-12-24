#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_DIR="${CODEX_BRIDGE_INSTALL_DIR:-$HOME/.gemini/config/plugins/codex-bridge}"
STATE_DIR="${CODEX_BRIDGE_STATE_DIR:-$HOME/.local/state/codex-bridge}"

case "${1:-install}" in
  uninstall|remove)
    rm -rf "$PLUGIN_DIR"
    echo "Removed plugin: $PLUGIN_DIR"
    if [[ "${2:-}" == "--purge" ]]; then
      rm -rf "$STATE_DIR"
      echo "Purged state: $STATE_DIR"
    else
      echo "State retained at: $STATE_DIR (use './install.sh uninstall --purge' to also remove it)"
    fi
    echo "Restart or refresh Antigravity if the plugin still appears in the UI."
    exit 0
    ;;
  install) ;;
  -h|--help|help)
    cat <<'EOF'
Usage:
  ./install.sh                    Install plugin to ~/.gemini/config/plugins/codex-bridge
  ./install.sh uninstall          Remove plugin (keep state & outputs)
  ./install.sh uninstall --purge  Remove plugin and local state/outputs

Optional environment variables during install:
  CODEX_BRIDGE_MODEL       Codex model slug (default: gpt-6.3-astra; set "" to follow ~/.codex/config.toml)
  CODEX_BRIDGE_EFFORT      Default reasoning effort (default: max)
  CODEX_BRIDGE_BIN         Explicit path to codex executable (auto-detected if omitted)
  CODEX_BRIDGE_PYTHON      Explicit path to python3 >= 3.9 (auto-detected if omitted)
  CODEX_BRIDGE_OUTPUT_DIR  Directory for saved full replies (default: ~/.local/state/codex-bridge/outputs)
  CODEX_BRIDGE_STATE_DIR   Directory for session state (default: ~/.local/state/codex-bridge)
EOF
    exit 0
    ;;
  *)
    echo "Unknown command: $1 (try './install.sh --help')" >&2
    exit 1
    ;;
esac

PYTHON_BIN="${CODEX_BRIDGE_PYTHON:-}"
if [[ -z "$PYTHON_BIN" ]]; then
  for cand in /opt/homebrew/bin/python3 /usr/local/bin/python3 "$(command -v python3 || true)"; do
    if [[ -n "$cand" && -x "$cand" ]]; then
      PYTHON_BIN="$cand"
      break
    fi
  done
fi
if [[ -z "$PYTHON_BIN" || ! -x "$PYTHON_BIN" ]]; then
  echo "Error: python3 not found. Install Python 3.9+ or set CODEX_BRIDGE_PYTHON." >&2
  exit 1
fi
"$PYTHON_BIN" -c 'import sys; assert sys.version_info >= (3, 9), sys.version' || {
  echo "Error: Python 3.9+ is required ($PYTHON_BIN)." >&2
  exit 1
}

CODEX_BIN="${CODEX_BRIDGE_BIN:-}"
if [[ -z "$CODEX_BIN" ]]; then
  if [[ -x "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex" ]]; then
    CODEX_BIN="/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"
  elif command -v codex >/dev/null 2>&1; then
    CODEX_BIN="$(command -v codex)"
  fi
fi
if [[ -z "$CODEX_BIN" ]]; then
  echo "Warning: codex executable not found right now."
  echo "Install Codex (ChatGPT Desktop or Codex CLI) or re-run with CODEX_BRIDGE_BIN=/path/to/codex."
else
  echo "Detected codex: $CODEX_BIN"
fi

mkdir -p "$PLUGIN_DIR/rules"
cp "$REPO_DIR/plugin/plugin.json" "$PLUGIN_DIR/plugin.json"
cp "$REPO_DIR/plugin/bridge.py" "$PLUGIN_DIR/bridge.py"
cp "$REPO_DIR/plugin/rules/AGENTS.md" "$PLUGIN_DIR/rules/AGENTS.md"
chmod 644 "$PLUGIN_DIR/plugin.json" "$PLUGIN_DIR/bridge.py" "$PLUGIN_DIR/rules/AGENTS.md"

PLUGIN_DIR="$PLUGIN_DIR" PYTHON_BIN="$PYTHON_BIN" CODEX_BIN="$CODEX_BIN" "$PYTHON_BIN" - <<'PY'
import json, os
from pathlib import Path

plugin_dir = Path(os.environ["PLUGIN_DIR"])
python_bin = os.environ["PYTHON_BIN"]
codex_bin = os.environ.get("CODEX_BIN", "")

env = {}
if codex_bin:
    env["CODEX_BRIDGE_BIN"] = codex_bin
for key in (
    "CODEX_BRIDGE_MODEL",
    "CODEX_BRIDGE_EFFORT",
    "CODEX_BRIDGE_STATE_DIR",
    "CODEX_BRIDGE_OUTPUT_DIR",
    "CODEX_BRIDGE_TMP_DIR",
):
    if key in os.environ:
        env[key] = os.environ[key]

server = {
    "command": python_bin,
    "args": ["-I", "-S", "-B", str(plugin_dir / "bridge.py"), "mcp"],
    "cwd": str(plugin_dir),
    "timeoutSeconds": -1,
    "tools": {
        "run": {"eager": True, "background": "off"},
        "wait": {"eager": True, "background": "always"},
        "status": {"eager": True, "background": "off"},
        "cancel": {"eager": True, "background": "off"},
    },
}
if env:
    server["env"] = env

cfg = {"mcpServers": {"codex-bridge": server}}
(plugin_dir / "mcp_config.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n")
PY

# 1-second offline MCP stdio handshake verification
"$PYTHON_BIN" - "$PYTHON_BIN" "$PLUGIN_DIR/bridge.py" <<'PY'
import json, subprocess, sys
py, bridge = sys.argv[1], sys.argv[2]
p = subprocess.Popen([py, "-I", "-S", "-B", bridge, "mcp"],
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
for req in (
    {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25"}},
    {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
):
    p.stdin.write(json.dumps(req) + "\n")
    p.stdin.flush()
    resp = json.loads(p.stdout.readline())
    assert "result" in resp, resp
tools = [t["name"] for t in resp["result"]["tools"]]
assert tools == ["run", "wait", "status", "cancel"], tools
p.stdin.close()
err = p.stderr.read()
assert p.wait(5) == 0 and not err, f"rc={p.returncode} err={err}"
PY

echo "Installed codex-bridge plugin to: $PLUGIN_DIR"
echo "MCP self-check passed (4 tools: run, wait, status, cancel)."
echo ""
echo "Next steps:"
echo "  1. Refresh or restart Antigravity (check Plugins -> Codex Bridge is enabled)."
echo "  2. Start a new Antigravity conversation and use it naturally."
echo "  3. To uninstall anytime: ./install.sh uninstall (or rm -rf \"$PLUGIN_DIR\")"
