# keqing-wrapper.sh —— 由 init.sh 写入 ~/.bashrc / ~/.zshrc 后自动加载，一般不用手动 source。
#
# 按传入的 claude / codex / both 选项加载函数，默认加载两者。需显式加 --enable-keqing 开启通知。
#   codex --enable-keqing    在本地 Codex 会话中启用 Slack 通知
#   codex / claude --enable-keqing --listen-on-slack [秒数]    空闲时接收本人回复，默认 600 秒
#   claude --enable-keqing   向上查找 .keqing-ts，询问主机名和会话名并生成 hooks 配置
#                            并通过 `claude --settings` 传入，事件消息经 Slack MCP 发到 .keqing-ts 指定的 thread
#   claude                   （等同 claude --disable-keqing）不加载 Keqing 的 hooks，claude 照常启动
#
# - 直接回车使用 [] 里的默认值；会话名同时通过 `claude --name` 设置
# - export KEQING_HOST=xxx      改主机名的默认值
# - KEQING_NO_ASK=1 claude ...  不询问，直接用默认值
# - KEQING_DISABLE=1            即使带了 --enable-keqing 也不启用
# - 会话中想打开 / 关闭又不影响其他 hooks：/exit 后执行 claude -c --enable-keqing / claude -c
# - -p/--print、-c/--continue、-r/--resume 时不询问（用默认值），但带 --enable-keqing 仍然启用 Keqing
#
# 再定义一个 keqing() 函数，在 Claude Code 输入框里以 `!` 开头执行：
#   ! keqing off     暂停 hooks（下一轮起生效）
#   ! keqing on      打开 hooks
#   ! keqing         查看状态
# 原理是在 claude 启动目录的 .claude/settings.local.json 里写 disableAllHooks，所以暂停期间
# 所有 hooks 和自定义 statusLine 都会停掉，从同一目录启动的会话共用这个开关。
# 下次在该目录启动 claude 时会自动撤销遗留的 keqing off。

if [ -z "${KEQING_HOME:-}" ]; then
  if [ -n "${BASH_SOURCE[0]:-}" ]; then
    KEQING_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  else
    KEQING_HOME="$HOME/keqing"
  fi
fi

# Codex 只在显式启用时解析项目、询问标签并设置本次进程的通知目标。
# 保留 -- 后的原始参数（例如把 --enable-keqing 作为 prompt）。
if [ "${1:-both}" != claude ]; then
  codex() {
    local enabled=0 listen=0 arg
    local -a args
    args=()
    while [ "$#" -gt 0 ]; do
      arg="$1"
      shift
      case "$arg" in
        --enable-keqing)  enabled=1 ;;
        --disable-keqing) enabled=0 ;;
        --listen-on-slack|--listen-on-slack=*) listen=1; args+=("$arg") ;;
        --) args+=("--" "$@"); break ;;
        *) args+=("$arg") ;;
      esac
    done
    # 嵌套启动 codex 时也不要沿用外层会话的 thread。
    if [ "$enabled" -eq 1 ] && [ -z "${KEQING_DISABLE:-}" ]; then
      KEQING_CODEX_TARGET= KEQING_CODEX_LISTENER= python3 "$KEQING_HOME/keqing_codex.py" launch "${args[@]}"
    elif [ "$listen" -eq 1 ]; then
      printf '%s\n' '[Keqing] --listen-on-slack 需要同时启用 --enable-keqing，且不能禁用 Keqing' >&2
      return 2
    else
      KEQING_CODEX_TARGET= KEQING_CODEX_LISTENER= command codex "${args[@]}"
    fi
  }
fi
if [ "${1:-both}" = codex ]; then return 0; fi

claude() {
  local launch=1 ask=1 has_name=0 enabled=0 explicit=0 listen=0 name_arg="" prev="" arg
  local -a args
  args=()
  while [ "$#" -gt 0 ]; do
    arg="$1"
    shift
    case "$arg" in
      # Keqing 自己的参数，不传给 claude；两个都给时以后出现的为准
      --enable-keqing)  enabled=1; explicit=1; continue ;;
      --disable-keqing) enabled=0; explicit=1; continue ;;
      --listen-on-slack|--listen-on-slack=*) listen=1 ;;
      --) args+=("--" "$@"); break ;;
    esac
    if [ "${#args[@]}" -eq 0 ]; then  # 第一个（非 Keqing）参数是子命令时不启动会话
      case "$arg" in
        agents|attach|auth|auto-mode|doctor|gateway|import|install|logs|mcp|plugin|plugins) launch=0 ;;
        purge|respawn|rm|setup-token|stop|kill|ultrareview|update|upgrade) launch=0 ;;
      esac
    fi
    case "$arg" in
      -v|--version|-h|--help) launch=0 ;;
      -p|--print|-c|--continue|-r|--resume|--resume=*) ask=0 ;;
      -n|--name) has_name=1 ;;
      --name=*) has_name=1; name_arg="${arg#--name=}" ;;
    esac
    case "$prev" in -n|--name) name_arg="$arg" ;; esac
    prev="$arg"
    args+=("$arg")
  done

  [ -n "${KEQING_DISABLE:-}" ] && enabled=0
  if [ "$listen" -eq 1 ] && { [ "$enabled" -ne 1 ] || [ "$launch" -eq 0 ]; }; then
    printf '%s\n' '[Keqing] --listen-on-slack 需要在启用了 --enable-keqing 的交互式会话中使用' >&2
    return 2
  fi
  local tsfile="" kq="$KEQING_HOME/keqing_claude.py"
  if [ "$launch" -eq 0 ]; then
    command claude "${args[@]}"
    return
  fi
  if [ "$enabled" -eq 1 ]; then
    tsfile="$(python3 "$KEQING_HOME/keqing.py" find "$PWD")" || tsfile=""
  else
    tsfile="$(python3 "$KEQING_HOME/keqing.py" find "$PWD" 2>/dev/null)" || tsfile=""
  fi
  if [ -z "$tsfile" ]; then
    if [ "$listen" -eq 1 ]; then return 1; fi
    KEQING_SESSION_DIR= command claude "${args[@]}"
    return
  fi

  # 撤销上次会话遗留的 `keqing off`（不撤销的话，这次启动的其他 hooks 和 statusLine 也会被关着）
  python3 "$kq" launch --dir "$PWD" $([ "$enabled" -eq 0 ] && echo --disabled) >&2

  if [ "$enabled" -eq 0 ]; then
    if [ "$explicit" -eq 1 ] || [ -n "${KEQING_DISABLE:-}" ]; then
      printf '[Keqing] 本次不加载 Keqing 的 hooks\n' >&2
    elif [ -t 0 ] && [ -t 2 ]; then
      printf '[Keqing] 未启用（启动时加 --enable-keqing 启用）\n' >&2
    fi
    KEQING_SESSION_DIR= command claude "${args[@]}"
    return
  fi

  { [ -t 0 ] && [ -t 1 ]; } || ask=0
  [ -n "${KEQING_NO_ASK:-}" ] && ask=0

  local proj="${tsfile%/.keqing-ts}" def_host def_name host name
  def_host="${KEQING_HOST:-$(hostname -s 2>/dev/null || hostname)}"
  def_name="${name_arg:-${proj##*/}}"
  def_name="${def_name:-claude}"
  host="$def_host"; name="$def_name"

  if [ "$ask" -eq 1 ]; then
    printf '[Keqing] 已启用：%s\n' "$tsfile" >&2
    printf '[Keqing] 主机名 [%s]: ' "$def_host" >&2
    IFS= read -r host || { echo >&2; return 130; }
    host="${host:-$def_host}"
    if [ "$has_name" -eq 0 ]; then
      printf '[Keqing] 会话名 [%s]: ' "$def_name" >&2
      IFS= read -r name || { echo >&2; return 130; }
      name="${name:-$def_name}"
    fi
  fi

  if [ "$listen" -eq 1 ]; then
    if [ "$ask" -eq 1 ] && [ "$has_name" -eq 0 ]; then
      args=(--name "$name" "${args[@]}")
    fi
    KEQING_SESSION_DIR="$PWD" python3 -Es "$kq" listen --host="$host" --name="$name" "$tsfile" -- "${args[@]}"
    return
  fi

  local settings
  if ! settings="$(python3 "$kq" settings --host="$host" --name="$name" "$tsfile")"; then
    printf '[Keqing] 本次不启用 Keqing\n' >&2
    command claude "${args[@]}"
    return
  fi

  # KEQING_SESSION_DIR 让会话里的 `! keqing on/off` 知道该改哪个目录（即使 claude 中途 cd 到了别处）
  if [ "$ask" -eq 1 ] && [ "$has_name" -eq 0 ]; then
    KEQING_SESSION_DIR="$PWD" command claude --settings "$settings" --name "$name" "${args[@]}"
  else
    KEQING_SESSION_DIR="$PWD" command claude --settings "$settings" "${args[@]}"
  fi
}

keqing() {
  case "${1:-status}" in
    on|off|status) ;;
    *) printf '用法: keqing [on|off|status]   （在 Claude Code 里输入 `! keqing off` 暂停、`! keqing on` 打开）\n' >&2
       return 1 ;;
  esac
  if [ -z "${KEQING_SESSION_DIR:-}" ]; then
    printf '[Keqing] 当前不在启用了 Keqing 的 claude 会话里。请在 Claude Code 输入框里输入 `! keqing %s`\n' \
      "${1:-status}" >&2
    return 1
  fi
  python3 "$KEQING_HOME/keqing_claude.py" "${1:-status}" --dir "$KEQING_SESSION_DIR"
}
