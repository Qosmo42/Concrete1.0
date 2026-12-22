#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$REPO_ROOT/.env"
COMPOSE_FILE="$REPO_ROOT/docker-compose.warm.yml"

DRY_RUN=0
ACTION="wizard"

# ---------------------------------------------------------------------------
# Terminal formatting (disabled when not attached to a TTY or NO_COLOR is set)
# ---------------------------------------------------------------------------
if [[ -t 1 ]] && [[ -z "${NO_COLOR:-}" ]]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
  C_CYAN=$'\033[36m'
else
  C_RESET="" C_BOLD="" C_DIM="" C_GREEN="" C_YELLOW="" C_RED="" C_CYAN=""
fi

info() { printf "%s[i]%s %s\n" "$C_CYAN" "$C_RESET" "$*"; }
ok()   { printf "%s[ok]%s %s\n" "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf "%s[warn]%s %s\n" "$C_YELLOW" "$C_RESET" "$*"; }
err()  { printf "%s[err]%s %s\n" "$C_RED" "$C_RESET" "$*" >&2; }

print_banner() {
  cat <<EOF
${C_BOLD}${C_CYAN}
  _   _  ____  ___  ____     ____          _                    _     _     __  __
 | | | |/ ___|/ _ \/ ___|   / ___|   _ ___| |_ ___  _ __ ___   | |   | |   |  \/  |
 | | | | |  _| | | \___ \  | |  | | | / __| __/ _ \| '_ \` _ \  | |   | |   | |\/| |
 | |_| | |_| | |_| |___) | | |__| |_| \__ \ || (_) | | | | | | | |___| |___| |  | |
  \___/ \____|\___/|____/   \____\__,_|___/\__\___/|_| |_| |_| |_____|_____|_|  |_|
${C_RESET}${C_DIM}  Zero-Docker Native Qwen 3.6, Local Docker (Qwen 4), or Remote LAN GPU Offload for UGOS Pro${C_RESET}

EOF
}

usage() {
  cat <<'EOF'
Usage: ./setup.sh [OPTIONS]

Interactive setup wizard for replacing UGOS AI Console's bundled 35B model with:
  - Mode 1 (native):   Zero-Docker Qwen3.6-35B-A3B on UGOS's tuned engine (400 tok/s prefill, 10.6 tok/s, 2.7s Vision)
  - Mode 2 (warm):     Always-on local Docker container (Qwen4 or any GGUF, 0 ms cold start)
  - Mode 3 (ondemand): Ephemeral local Docker container (0 GB idle RAM, ~50s wake-up)
  - Mode 4 (remote):   Remote LAN GPU / OpenAI-compatible server offload (0 GB NAS RAM, 41+ tok/s)

Options:
  --dry-run      Run auto-detection & interactive prompts, print generated .env
                 and planned commands without modifying files or starting Docker
  --status       Inspect current installation, Docker container, proxies & API
  --uninstall    Restore original UGOS llama-server and optionally stop container
  -h, --help     Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --status)
      ACTION="status"
      shift
      ;;
    --uninstall)
      ACTION="uninstall"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      usage >&2
      exit 1
      ;;
  esac
done

prompt_choice() {
  local prompt_text="$1"
  local default_val="$2"
  local reply=""
  if [[ -t 0 ]]; then
    read -r -p "${C_BOLD}${prompt_text}${C_RESET} [${default_val}]: " reply || true
  fi
  printf '%s' "${reply:-$default_val}"
}

prompt_secret() {
  local prompt_text="$1"
  local reply=""
  if [[ -t 0 ]]; then
    read -r -s -p "${C_BOLD}${prompt_text}${C_RESET} [leave empty if none]: " reply || true
    echo "" >&2
  fi
  printf '%s' "$reply"
}

prompt_yn() {
  local prompt_text="$1"
  local default_val="$2"
  local hint="[y/N]"
  [[ "$default_val" == "y" ]] && hint="[Y/n]"
  local reply=""
  if [[ -t 0 ]]; then
    read -r -p "${C_BOLD}${prompt_text}${C_RESET} ${hint}: " reply || true
  fi
  reply="${reply:-$default_val}"
  case "$reply" in
    y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

detect_ugos_sycl_dir() {
  local candidate
  for candidate in /volume*/@aiconsole/llamacppSycl/llama-sycl/llama-sycl; do
    if [[ -d "$candidate" ]] && [[ -x "$candidate/.llama-server" ]]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  printf '%s' "/volume2/@aiconsole/llamacppSycl/llama-sycl/llama-sycl"
  return 1
}

detect_render_gid() {
  local gid
  gid=$(getent group render 2>/dev/null | cut -d: -f3 || true)
  printf '%s' "${gid:-105}"
}

detect_video_gid() {
  local gid
  gid=$(getent group video 2>/dev/null | cut -d: -f3 || true)
  printf '%s' "${gid:-44}"
}

detect_ram_gib() {
  if [[ -r /proc/meminfo ]]; then
    awk '/^MemTotal:/ { printf "%d", ($2 + 524288) / 1048576 }' /proc/meminfo
  else
    printf '0'
  fi
}

recommend_mem_limit() {
  local family="$1"
  local device_flag="$2"
  local ram_gib="$3"
  if [[ "$device_flag" == "SYCL0" ]] && [[ "$ram_gib" -ge 56 ]]; then
    # SYCL buffer preallocation for unified KV + FP16 vision needs >35 GiB headroom
    printf '48g'
  elif [[ "$family" == "qwen36" ]]; then
    if [[ "$ram_gib" -ge 40 ]]; then
      printf '32g'
    elif [[ "$ram_gib" -ge 32 ]]; then
      printf '24g'
    else
      printf '20g'
    fi
  else
    if [[ "$ram_gib" -ge 56 ]]; then
      printf '48g'
    elif [[ "$ram_gib" -ge 40 ]]; then
      printf '36g'
    else
      printf '28g'
    fi
  fi
}

detect_best_model_dir() {
  local best_vol=""
  local best_avail=0
  local vol avail
  for vol in /volume*; do
    [[ -d "$vol" ]] || continue
    avail=$(df -PB1G "$vol" 2>/dev/null | awk 'NR==2 { gsub(/G/,"",$4); print $4 }' || echo 0)
    if [[ "${avail:-0}" -gt "$best_avail" ]]; then
      best_avail="$avail"
      best_vol="$vol"
    fi
  done
  if [[ -n "$best_vol" ]]; then
    printf '%s/docker/ugos-custom-llm/models' "$best_vol"
  else
    printf '%s/models' "$REPO_ROOT"
  fi
}

list_volumes_summary() {
  local found=0
  local vol
  for vol in /volume*; do
    [[ -d "$vol" ]] || continue
    found=1
    df -h "$vol" | awk 'NR==2 { printf "  - %s: %s free of %s (%s)\n", $6, $4, $2, $1 }'
  done
  if [[ "$found" -eq 0 ]]; then
    echo "  - (no /volume* mounts detected; using local path $REPO_ROOT/models)"
  fi
}

run_status() {
  print_banner
  info "Checking UGOS Custom LLM status..."
  echo ""

  local sycl_dir="/volume2/@aiconsole/llamacppSycl/llama-sycl/llama-sycl"
  if [[ -f /etc/ugos-custom-llm/config.env ]]; then
    sycl_dir=$(grep '^UGOS_LLAMA_SYCL_DIR=' /etc/ugos-custom-llm/config.env | head -n1 | cut -d= -f2- || echo "$sycl_dir")
    ok "Installed config: /etc/ugos-custom-llm/config.env"
    grep -E '^(UGOS_CUSTOM_MODE|MODEL_FILE|PLE_FILE|NATIVE_CHAT_TEMPLATE_FILE|REASONING_BUDGET|LLAMA_CPP_IMAGE|WARM_BIND_PORT|REMOTE_BASE_URL|REMOTE_MODEL_ID)=' /etc/ugos-custom-llm/config.env | sed 's/^/    /'
  else
    warn "Hook not installed (/etc/ugos-custom-llm/config.env missing)"
  fi

  if [[ -f "$sycl_dir/llama-server.ugos.bak" ]]; then
    ok "Original UGOS backup exists: $sycl_dir/llama-server.ugos.bak"
  else
    warn "No UGOS backup at $sycl_dir/llama-server.ugos.bak"
  fi

  echo ""
  info "Docker container (ugos-custom-llama):"
  if command -v docker >/dev/null 2>&1; then
    docker ps -a --filter "name=^ugos-custom-llama$" --format "  - {{.Names}}: {{.Status}} ({{.Image}})" || true
  else
    echo "  - docker CLI not present (normal in native or remote mode)"
  fi

  echo ""
  info "UGOS AI gateway & proxy processes:"
  ps -eo pid,ppid,stat,args | grep -E 'infer_gateway_serv|unix-tcp-proxy\.py|remote-http-proxy\.py|\.llama-server' | grep -v grep | sed 's/^/  /' || echo "  (none running)"

  echo ""
  info "Checking UGOS AI gateway API (http://127.0.0.1:62891/v1/models):"
  if command -v curl >/dev/null 2>&1 && curl -fsS http://127.0.0.1:62891/v1/models >/dev/null 2>&1; then
    curl -fsS http://127.0.0.1:62891/v1/models | head -c 300
    echo ""
  else
    warn "UGOS gateway port 62891 is not reachable right now"
  fi
}

run_uninstall() {
  print_banner
  info "Starting safe rollback to original UGOS launcher..."
  local sycl_dir
  sycl_dir=$(detect_ugos_sycl_dir || true)
  if [[ -f /etc/ugos-custom-llm/config.env ]]; then
    sycl_dir=$(grep '^UGOS_LLAMA_SYCL_DIR=' /etc/ugos-custom-llm/config.env | head -n1 | cut -d= -f2- || echo "$sycl_dir")
  fi

  if [[ "$DRY_RUN" -eq 1 ]]; then
    info "[dry-run] Would run: sudo UGOS_LLAMA_SYCL_DIR='$sycl_dir' $REPO_ROOT/scripts/uninstall.sh"
    info "[dry-run] Would ask to stop docker compose container and restart llama_serv_sycl@aiconsole.service"
    return 0
  fi

  if [[ -f "$sycl_dir/llama-server.ugos.bak" ]]; then
    sudo UGOS_LLAMA_SYCL_DIR="$sycl_dir" "$REPO_ROOT/scripts/uninstall.sh"
  else
    warn "No backup found at $sycl_dir/llama-server.ugos.bak — skipping wrapper restore."
  fi

  if [[ -f "$COMPOSE_FILE" ]] && command -v docker >/dev/null 2>&1; then
    if docker ps -a --format '{{.Names}}' | grep -qx "ugos-custom-llama"; then
      if prompt_yn "Stop and remove the Docker container 'ugos-custom-llama'?" "y"; then
        docker compose -f "$COMPOSE_FILE" down || docker rm -f ugos-custom-llama >/dev/null 2>&1 || true
        ok "Container stopped."
      fi
    fi
  fi

  if command -v systemctl >/dev/null 2>&1; then
    if prompt_yn "Restart UGOS AI service (llama_serv_sycl@aiconsole.service) now?" "y"; then
      sudo systemctl restart llama_serv_sycl@aiconsole.service
      ok "UGOS AI service restarted."
    fi
  fi
}

preflight_common() {
  info "Checking core host tools..."
  local missing=0
  for tool in python3 curl; do
    if command -v "$tool" >/dev/null 2>&1; then
      ok "Found $tool ($(command -v "$tool"))"
    else
      err "Missing required tool: $tool"
      missing=1
    fi
  done
  if [[ "$missing" -ne 0 ]] && [[ "$DRY_RUN" -eq 0 ]]; then
    exit 1
  fi
}

preflight_docker() {
  info "Checking Docker & Intel GPU device..."
  local missing=0
  if command -v docker >/dev/null 2>&1; then
    ok "Found docker ($(command -v docker))"
    if docker compose version >/dev/null 2>&1; then
      ok "Found docker compose ($(docker compose version --short 2>/dev/null || echo ok))"
    else
      err "Docker Compose v2 plugin is missing."
      missing=1
    fi
    if ! docker info >/dev/null 2>&1; then
      warn "Current user cannot talk to Docker daemon without sudo."
    fi
  else
    err "Missing required tool for local mode: docker"
    missing=1
  fi

  if [[ -e /dev/dri/renderD128 ]]; then
    ok "Found Intel GPU render device: /dev/dri/renderD128"
  else
    warn "/dev/dri/renderD128 not found — GPU offload requires enabling iGPU or running 'remote' mode."
  fi

  if [[ "$missing" -ne 0 ]] && [[ "$DRY_RUN" -eq 0 ]]; then
    cat <<'EOF'

Prerequisites for Docker Modes ('warm' / 'ondemand') on UGOS Pro:
  1. Open UGOS App Center and install "Docker" and "AI Console" (Uliya).
  2. In AI Console, download the built-in 35B model ("Qwen3.5-35B-A3B") once.
  3. Enable SSH in Control Panel -> Terminal & SNMP -> SSH.
  (Tip: Modes 'native' and 'remote' both run WITHOUT Docker!)
EOF
    exit 1
  fi
}

probe_remote_models() {
  local base_url="$1"
  local api_key="$2"
  local root_url
  root_url="${base_url%/}"
  root_url="${root_url%/v1}"

  local -a auth_hdr=()
  if [[ -n "$api_key" ]]; then
    auth_hdr=(-H "Authorization: Bearer ${api_key}")
  fi

  local out=""
  if out=$(curl -fsS --max-time 6 "${auth_hdr[@]}" "${root_url}/v1/models" 2>/dev/null); then
    echo ""
    ok "Connected to ${root_url}/v1/models! Available models on remote server:"
    python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
    for m in d.get("data", [])[:15]:
        print("   -", m.get("id", "?"))
except Exception:
    pass
' <<<"$out"
    echo ""
    return 0
  fi
  return 1
}

run_remote_wizard() {
  local detected_sycl_dir="$1"
  echo ""
  echo "${C_BOLD}Remote Step 2/3 — Remote Endpoint Configuration${C_RESET}"
  info "Works with vLLM, llama.cpp server, Ollama, or any OpenAI-compatible LAN GPU endpoint."
  local remote_url remote_key remote_model strip_choice strip_bool="true" verify_bool="true" health_ok_bool="false" health_default="n" sycl_dir
  remote_url=$(prompt_choice "Remote server base URL (e.g. http://gpu-host.local:8000)" "http://127.0.0.1:8000")
  remote_key=$(prompt_secret "Optional Bearer API key")

  if [[ "$DRY_RUN" -eq 0 ]]; then
    if ! probe_remote_models "$remote_url" "$remote_key"; then
      warn "Could not reach ${remote_url%/}/v1/models right now (normal for some strict cloud OpenAI endpoints)."
      health_default="y"
    fi
  fi

  remote_model=$(prompt_choice "Remote model ID to request (leave empty to keep UGOS default)" "")
  echo "  Strip llama.cpp-only JSON fields (id_slot, cache_prompt, n_predict)? Recommended for vLLM/Ollama/OpenAI APIs."
  strip_choice=$(prompt_choice "Strip llama.cpp-only fields? (y/n)" "y")
  [[ "$strip_choice" =~ ^(n|N|no|NO|false)$ ]] && strip_bool="false"

  echo "  Always report HTTP 200 on /health? Recommended for cloud APIs that do not expose /health or GET /v1/models."
  if prompt_yn "Enable --health-always-ok?" "$health_default"; then
    health_ok_bool="true"
  fi

  if [[ "$remote_url" == https://* ]]; then
    if ! prompt_yn "Verify TLS certificate (choose No only for self-signed LAN certs)?" "y"; then
      verify_bool="false"
    fi
  fi

  sycl_dir=$(prompt_choice "UGOS llama-sycl directory" "$detected_sycl_dir")

  local env_content
  env_content=$(cat <<EOF
UGOS_CUSTOM_MODE=remote
INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF
SERVED_MODEL_ALIAS=Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF
PARALLEL_SLOTS=7
CTX_SIZE=65536
REMOTE_BASE_URL=${remote_url}
REMOTE_MODEL_ID=${remote_model}
REMOTE_API_KEY=${remote_key}
REMOTE_STRIP_LLAMACPP_FIELDS=${strip_bool}
REMOTE_VERIFY_TLS=${verify_bool}
REMOTE_TIMEOUT=300
REMOTE_PROBE_TIMEOUT=5
REMOTE_HEALTH_ALWAYS_OK=${health_ok_bool}
UGOS_LLAMA_SYCL_DIR=${sycl_dir}
UGOS_SOCK_DIR=/run/ugreen/llama-gw-socks
EOF
)

  echo ""
  echo "${C_BOLD}Summary of Remote Configuration:${C_RESET}"
  echo "  Mode:             remote (0 GB NAS RAM, HTTP-aware Unix proxy)"
  echo "  Remote URL:       ${remote_url}"
  echo "  Remote Model:     ${remote_model:-<passthrough>}"
  echo "  API Key:          $([[ -n "$remote_key" ]] && echo '<configured (root-only 0600)>' || echo '<none>')"
  echo "  Strip fields:     ${strip_bool}"
  echo "  Health always OK: ${health_ok_bool}"
  echo ""

  if [[ "$DRY_RUN" -eq 1 ]]; then
    info "[dry-run] Generated .env preview (API key redacted):"
    echo "----------------------------------------"
    printf '%s\n' "$env_content" | sed 's/^REMOTE_API_KEY=.*/REMOTE_API_KEY=<redacted>/'
    echo "----------------------------------------"
    info "[dry-run] Next step would be: sudo '$REPO_ROOT/scripts/install.sh' '$ENV_FILE'"
    return 0
  fi

  if ! prompt_yn "Write configuration to $ENV_FILE?" "y"; then
    warn "Aborted before making changes."
    return 0
  fi
  printf '%s\n' "$env_content" > "$ENV_FILE"
  chmod 0600 "$ENV_FILE"
  ok "Saved $ENV_FILE (0600)"

  echo ""
  if prompt_yn "Install reversible UGOS hook now (creates llama-server.ugos.bak)?" "y"; then
    sudo "$REPO_ROOT/scripts/install.sh" "$ENV_FILE"
    ok "UGOS hook installed in remote mode."
    if command -v systemctl >/dev/null 2>&1 && prompt_yn "Restart llama_serv_sycl@aiconsole.service now so UGOS picks up remote offload?" "y"; then
      sudo systemctl restart llama_serv_sycl@aiconsole.service
      ok "UGOS AI gateway restarted!"
    fi
  fi
  echo ""
  ok "Remote offload configured! Open Uliya in UGOS and send a test message."
}

run_native_wizard() {
  local detected_sycl_dir="$1"
  local ram_gib="$2"
  echo ""
  echo "${C_BOLD}Native Step 2/3 — Choose Verified UGOS-Native Qwen 3.6 Quant${C_RESET}"
  info "Zero Docker required! Runs directly on UGOS's tuned .llama-server (llama.opt.so)."
  warn "Compatibility rule: UGOS's RunFfnMoeFusion kernel ONLY supports Q4_K / Q6_K / Q8_0 weights."
  echo "  1) UD-Q4_K_M [Recommended]   20.61 GiB — 399.5 tok/s prefill, 11.8-12.0 tok/s decode, 1.8-2.3s Vision, 20.8 GiB free RAM"
  echo "  2) UD-Q4_K_XL                20.82 GiB — 10.21 tok/s decode, 3.01s Vision"
  local n_choice quant_slug="q4km" model_file="Qwen3.6-35B-A3B-UD-Q4_K_M.gguf" mmproj_file="mmproj-F16.gguf"
  n_choice=$(prompt_choice "Select quant (1 or 2)" "1")
  if [[ "$n_choice" == "2" ]]; then
    quant_slug="q4kxl"
    model_file="Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf"
  fi

  echo ""
  echo "${C_BOLD}Native Step 3/3 — Confirm Storage Paths${C_RESET}"
  info "Tip: Never run 'chmod' on UGOS ACL-managed '/volume*/docker' root folders; create a dedicated subfolder."
  local default_model_dir model_dir sycl_dir
  default_model_dir=$(detect_best_model_dir)
  model_dir=$(prompt_choice "Model storage directory" "$default_model_dir")
  sycl_dir=$(prompt_choice "UGOS llama-sycl directory" "$detected_sycl_dir")

  local env_content
  env_content=$(cat <<EOF
UGOS_CUSTOM_MODE=native
INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF
SERVED_MODEL_ALIAS=Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF
MODEL_STORAGE_DIR=${model_dir}
MODEL_FILE=${model_file}
MMPROJ_FILE=${mmproj_file}
NATIVE_CHAT_TEMPLATE_FILE=auto
REASONING_BUDGET=
EXTRA_LLAMA_ARGS=
UGOS_LLAMA_SYCL_DIR=${sycl_dir}
UGOS_SOCK_DIR=/run/ugreen/llama-gw-socks
EOF
)

  echo ""
  echo "${C_BOLD}Summary of Native Configuration:${C_RESET}"
  echo "  Mode:      native (Zero Docker — UGOS .llama-server + llama.opt.so)"
  echo "  Model:     ${model_file}"
  echo "  Vision:    ${mmproj_file} (UGOS chat_template.jinja auto)"
  echo "  Models in: ${model_dir} (host RAM: ${ram_gib} GiB)"
  echo ""

  local dl_args=(--family qwen36 --quant "$quant_slug" --dir "$model_dir")

  if [[ "$DRY_RUN" -eq 1 ]]; then
    info "[dry-run] Generated .env preview:"
    echo "----------------------------------------"
    printf '%s\n' "$env_content"
    echo "----------------------------------------"
    info "[dry-run] Next steps would be:"
    echo "  1. Save $ENV_FILE"
    echo "  2. $REPO_ROOT/scripts/download-model.sh ${dl_args[*]}"
    echo "  3. sudo '$REPO_ROOT/scripts/install.sh' '$ENV_FILE'"
    echo "  4. sudo systemctl restart llama_serv_sycl@aiconsole.service"
    return 0
  fi

  if ! prompt_yn "Write configuration to $ENV_FILE?" "y"; then
    warn "Aborted before making changes."
    return 0
  fi
  printf '%s\n' "$env_content" > "$ENV_FILE"
  ok "Saved $ENV_FILE"

  local need_dl=0
  for rel in "$model_file" "$mmproj_file"; do
    [[ -f "$model_dir/$rel" ]] || need_dl=1
  done
  if [[ "$need_dl" -eq 1 ]]; then
    if prompt_yn "Download required model files into '$model_dir' now?" "y"; then
      "$REPO_ROOT/scripts/download-model.sh" "${dl_args[@]}"
    else
      warn "Skipping download. Download files manually before activating the hook."
    fi
  else
    ok "All selected model files already exist in $model_dir"
  fi

  echo ""
  if prompt_yn "Install reversible UGOS hook now (creates llama-server.ugos.bak)?" "y"; then
    sudo "$REPO_ROOT/scripts/install.sh" "$ENV_FILE"
    ok "UGOS hook installed in native mode."
    if command -v systemctl >/dev/null 2>&1 && prompt_yn "Restart llama_serv_sycl@aiconsole.service now so UGOS loads Qwen 3.6 natively?" "y"; then
      sudo systemctl restart llama_serv_sycl@aiconsole.service
      ok "UGOS AI gateway restarted!"
    fi
  else
    info "Skipped UGOS hook install. Install later anytime with: sudo ./scripts/install.sh"
  fi

  echo ""
  ok "All done! Open Uliya in UGOS and send a test message."
  info "Rollback anytime with: ./setup.sh --uninstall"
}

run_wizard() {
  print_banner
  preflight_common

  local ram_gib render_gid video_gid detected_sycl_dir s_found=0
  ram_gib=$(detect_ram_gib)
  render_gid=$(detect_render_gid)
  video_gid=$(detect_video_gid)
  if detected_sycl_dir=$(detect_ugos_sycl_dir); then
    s_found=1
  fi

  echo ""
  info "Detected Hardware & UGOS Paths:"
  echo "  - System RAM:       ${ram_gib} GiB"
  echo "  - GPU Device GIDs:  render=${render_gid}, video=${video_gid}"
  if [[ "$s_found" -eq 1 ]]; then
    echo "  - UGOS llama-sycl:  ${detected_sycl_dir} (verified)"
  else
    warn "UGOS .llama-server not auto-detected at ${detected_sycl_dir} (is AI Console installed?)"
  fi
  echo "  - Available Volumes:"
  list_volumes_summary

  echo ""
  echo "${C_BOLD}Step 1 — Choose Operating Mode${C_RESET}"
  echo "  1) native [Recommended Local — Zero Docker!]  Qwen3.6 on UGOS's tuned engine (400 tok/s prefill, 11.8-12 tok/s, 1.8-2.3s Vision)"
  echo "  2) warm [Local Docker]                      Always-on Docker container (Qwen4 or any GGUF, 0 ms cold start)"
  echo "  3) ondemand [Local Docker]                  Ephemeral Docker container (0 GB idle RAM, ~50s wake-up)"
  echo "  4) remote [LAN GPU / Cloud API]             Offload to vLLM / Ollama / llama.cpp / OpenAI API (0 GB NAS RAM, 41+ tok/s)"
  local mode_choice mode="native"
  mode_choice=$(prompt_choice "Select mode (1, 2, 3 or 4)" "1")
  case "$mode_choice" in
    2) mode="warm" ;;
    3) mode="ondemand" ;;
    4)
      run_remote_wizard "$detected_sycl_dir"
      return 0
      ;;
    *)
      run_native_wizard "$detected_sycl_dir" "${ram_gib:-64}"
      return 0
      ;;
  esac

  preflight_docker

  echo ""
  echo "${C_BOLD}Step 2/6 — Choose Local Model Family (Docker)${C_RESET}"
  echo "  1) Qwen3.6-35B-A3B  ~17-22 GiB total (tip: Mode 1 'native' is faster without Docker on 64 GB iDX6011 Pro)"
  echo "  2) Qwen4-35B-A3B   [Recommended for Docker — requires 64 GB NAS]  ~40-44 GiB total (+20B Engram table; ~7.1-7.4 tok/s)"
  local fam_choice family="qwen36"
  fam_choice=$(prompt_choice "Select model family (1 or 2)" "1")
  [[ "$fam_choice" == "2" ]] && family="qwen4"

  echo ""
  echo "${C_BOLD}Step 3/6 — Choose GPU Backend${C_RESET}"
  local bk_choice image device_flag fa_flag kv_type
  if [[ "$family" == "qwen36" ]]; then
    echo "  1) Vulkan [Recommended for Qwen3.6]    82.6 tok/s prefill, 9.10 tok/s decode, only 25.9 GiB RAM"
    echo "  2) Intel SYCL                          49.4 tok/s prefill, 8.45 tok/s decode, 3.98s Vision (needs 48g cap)"
    bk_choice=$(prompt_choice "Select backend (1 or 2)" "1")
    if [[ "$bk_choice" == "2" ]]; then
      image="ghcr.io/ggml-org/llama.cpp:server-intel"
      device_flag="SYCL0"
      fa_flag="off"
      kv_type="f16"
    else
      image="ghcr.io/ggml-org/llama.cpp:server-vulkan"
      device_flag="Vulkan0"
      fa_flag="on"
      kv_type="q8_0"
    fi
  else
    echo "  1) Intel SYCL [Recommended for Qwen4]  Fast XMX prompt prefill (277.8 tok/s — 4.6x faster on Uliya prompts!)"
    echo "  2) Vulkan                              Higher Qwen4 decode (9.65 tok/s), slower prefill (60.4 tok/s)"
    bk_choice=$(prompt_choice "Select backend (1 or 2)" "1")
    if [[ "$bk_choice" == "2" ]]; then
      image="ghcr.io/ggml-org/llama.cpp:server-vulkan"
      device_flag="Vulkan0"
      fa_flag="on"
      kv_type="q8_0"
    else
      image="ghcr.io/ggml-org/llama.cpp:server-intel"
      device_flag="SYCL0"
      fa_flag="off"
      kv_type="f16"
    fi
  fi

  local quant_slug model_file eng_slug="q8" ple_file="" mmproj_file="mmproj-F16.gguf" reasoning_budget=""
  echo ""
  if [[ "$family" == "qwen36" ]]; then
    reasoning_budget="0"
    echo "${C_BOLD}Step 4/6 — Choose Qwen3.6-35B-A3B Quantization${C_RESET}"
    echo "  1) UD-Q4_K_XL [Recommended]  20.82 GiB — Fastest & highest quality Qwen3.6 (8.45-9.10 tok/s)"
    echo "  2) UD-IQ4_XS                 16.51 GiB — Smaller disk footprint (7.17 tok/s on SYCL)"
    echo "  3) UD-Q4_K_M                 20.61 GiB — Classic balanced Q4_K_M quant"
    local q36_choice
    q36_choice=$(prompt_choice "Select quant (1, 2 or 3)" "1")
    case "$q36_choice" in
      2)
        quant_slug="iq4xs"
        model_file="Qwen3.6-35B-A3B-UD-IQ4_XS.gguf"
        ;;
      3)
        quant_slug="q4km"
        model_file="Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"
        ;;
      *)
        quant_slug="q4kxl"
        model_file="Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf"
        ;;
    esac
  else
    echo "${C_BOLD}Step 4/6 — Choose Qwen4-35B-A3B Quantization${C_RESET}"
    echo "  1) UD-IQ4_XS [Recommended]  19.11 GiB — Fastest measured Qwen4 quant on Intel SYCL"
    echo "  2) UD-Q4_K_XL               23.02 GiB — Maximum 4-bit precision"
    echo "  3) UD-Q3_K_XL               18.03 GiB — Smallest disk (note: slower decode than IQ4_XS on SYCL)"
    local q4_choice
    q4_choice=$(prompt_choice "Select quant (1, 2 or 3)" "1")
    case "$q4_choice" in
      2)
        quant_slug="q4kxl"
        model_file="UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf"
        ;;
      3)
        quant_slug="q3kxl"
        model_file="UD-Q3_K_XL/Qwen4-35B-A3B-UD-Q3_K_XL-00001-of-00002.gguf"
        ;;
      *)
        quant_slug="iq4xs"
        model_file="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
        ;;
    esac

    echo ""
    echo "${C_BOLD}Step 5/6 — Choose Qwen4 Engram (PLE) Table${C_RESET}"
    echo "  1) engram-Q8_0 [Recommended on 64 GB+]  20.27 GiB — Fast CPU lookup, best speed & quality"
    echo "  2) engram-IQ4_NL                         10.73 GiB — Saves ~10 GiB disk/RAM (~7-15% slower)"
    local eng_choice
    eng_choice=$(prompt_choice "Select engram (1 or 2)" "1")
    if [[ "$eng_choice" == "2" ]]; then
      eng_slug="iq4nl"
      ple_file="engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf_file"
    else
      eng_slug="q8"
      ple_file="engram/Qwen4-35B-A3B-engram-Q8_0.gguf_file"
    fi
  fi

  echo ""
  echo "${C_BOLD}Step 6/6 — Confirm Storage Paths${C_RESET}"
  info "Tip: Never run 'chmod' on UGOS ACL-managed '/volume*/docker' root folders; create a dedicated subfolder."
  local default_model_dir model_dir sycl_dir mem_limit
  default_model_dir=$(detect_best_model_dir)
  model_dir=$(prompt_choice "Model storage directory" "$default_model_dir")
  sycl_dir=$(prompt_choice "UGOS llama-sycl directory" "$detected_sycl_dir")
  mem_limit=$(recommend_mem_limit "$family" "$device_flag" "${ram_gib:-64}")

  local env_content
  env_content=$(cat <<EOF
UGOS_CUSTOM_MODE=${mode}
INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF
SERVED_MODEL_ALIAS=Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF
WARM_BIND_PORT=18080
MODEL_STORAGE_DIR=${model_dir}
MODEL_FILE=${model_file}
PLE_FILE=${ple_file}
MMPROJ_FILE=${mmproj_file}
REASONING_BUDGET=${reasoning_budget}
LLAMA_CPP_IMAGE=${image}
LLAMA_DEVICE_FLAG=${device_flag}
FLASH_ATTN_FLAG=${fa_flag}
KV_CACHE_TYPE=${kv_type}
PARALLEL_SLOTS=7
CTX_SIZE=65536
CTX_CHECKPOINTS=32
CACHE_RAM_MIB=8192
GPU_LAYERS=999
THREADS=8
THREADS_BATCH=12
BATCH_SIZE=2048
UBATCH_SIZE=1024
TEMP=0.7
TOP_P=0.8
TOP_K=20
MIN_P=0.0
EXTRA_LLAMA_ARGS=
RENDER_GID=${render_gid}
VIDEO_GID=${video_gid}
MEM_LIMIT=${mem_limit}
UGOS_LLAMA_SYCL_DIR=${sycl_dir}
UGOS_SOCK_DIR=/run/ugreen/llama-gw-socks
EOF
)

  echo ""
  echo "${C_BOLD}Summary of Configuration:${C_RESET}"
  echo "  Mode:      ${mode}"
  echo "  Family:    ${family}"
  echo "  Backend:   ${device_flag} (${image}, -fa ${fa_flag}, KV ${kv_type})"
  echo "  Model:     ${model_file}"
  echo "  Engram:    ${ple_file:-<none>}"
  echo "  Vision:    ${mmproj_file}"
  echo "  Models in: ${model_dir}"
  echo "  RAM Cap:   ${mem_limit} (host RAM: ${ram_gib} GiB)"
  echo ""

  local dl_args=(--family "$family" --quant "$quant_slug" --dir "$model_dir")
  [[ "$family" == "qwen4" ]] && dl_args+=(--engram "$eng_slug")

  if [[ "$DRY_RUN" -eq 1 ]]; then
    info "[dry-run] Generated .env preview:"
    echo "----------------------------------------"
    printf '%s\n' "$env_content"
    echo "----------------------------------------"
    info "[dry-run] Next steps would be:"
    echo "  1. Save $ENV_FILE"
    echo "  2. $REPO_ROOT/scripts/download-model.sh ${dl_args[*]}"
    [[ "$mode" == "warm" ]] && echo "  3. docker compose -f '$COMPOSE_FILE' up -d && warmup check on http://127.0.0.1:18080/v1/models"
    echo "  4. sudo '$REPO_ROOT/scripts/install.sh' '$ENV_FILE'"
    return 0
  fi

  if ! prompt_yn "Write configuration to $ENV_FILE?" "y"; then
    warn "Aborted before making changes."
    return 0
  fi
  printf '%s\n' "$env_content" > "$ENV_FILE"
  ok "Saved $ENV_FILE"

  local need_dl=0
  for rel in "$model_file" "$mmproj_file"; do
    [[ -f "$model_dir/$rel" ]] || need_dl=1
  done
  if [[ -n "$ple_file" ]] && [[ ! -f "$model_dir/$ple_file" ]]; then
    need_dl=1
  fi

  if [[ "$need_dl" -eq 1 ]]; then
    if prompt_yn "Download required model files into '$model_dir' now?" "y"; then
      "$REPO_ROOT/scripts/download-model.sh" "${dl_args[@]}"
    else
      warn "Skipping download. Download files manually before starting the container."
    fi
  else
    ok "All selected model files already exist in $model_dir"
  fi

  if [[ "$mode" == "warm" ]]; then
    if prompt_yn "Start standalone container now and verify health BEFORE hooking UGOS?" "y"; then
      docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d
      info "Waiting for http://127.0.0.1:18080/health (first start can take 40-75s)..."
      local ready=0
      for _ in $(seq 1 90); do
        if curl -fsS "http://127.0.0.1:18080/health" >/dev/null 2>&1; then
          ready=1
          break
        fi
        sleep 2
      done
      if [[ "$ready" -ne 1 ]]; then
        err "Container did not become healthy in time. Check: docker logs ugos-custom-llama"
        exit 1
      fi
      ok "Container is healthy!"

      info "Running quick 4-token warmup (absorbs one-time SYCL shader JIT ~45s)..."
      curl -fsS http://127.0.0.1:18080/v1/chat/completions \
        -H 'Content-Type: application/json' \
        -d '{"model":"Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF","messages":[{"role":"user","content":"Hi"}],"max_tokens":4,"temperature":0}' >/dev/null || true

      if curl -fsS http://127.0.0.1:18080/v1/models | grep -q "Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF"; then
        ok "Verified /v1/models serves alias Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF"
      else
        warn "Could not verify alias on /v1/models — check 'docker logs ugos-custom-llama'."
      fi
    fi
  fi

  echo ""
  warn "IMPORTANT: Before hooking UGOS, unload any active 35B model in AI Console to free RAM."
  if prompt_yn "Install reversible UGOS hook now (creates llama-server.ugos.bak)?" "y"; then
    sudo "$REPO_ROOT/scripts/install.sh" "$ENV_FILE"
    ok "UGOS hook installed."
    if command -v systemctl >/dev/null 2>&1 && prompt_yn "Restart llama_serv_sycl@aiconsole.service now so UGOS picks up the hook?" "y"; then
      sudo systemctl restart llama_serv_sycl@aiconsole.service
      ok "UGOS AI gateway restarted!"
    fi
  else
    info "Skipped UGOS hook install. Install later anytime with: sudo ./scripts/install.sh"
  fi

  echo ""
  ok "All done! Open Uliya in UGOS and send a test message."
  info "Rollback anytime with: ./setup.sh --uninstall"
}

case "$ACTION" in
  status)
    run_status
    ;;
  uninstall)
    run_uninstall
    ;;
  wizard)
    run_wizard
    ;;
esac
