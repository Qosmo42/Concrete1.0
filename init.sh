#!/usr/bin/env bash
# Keqing 初始化
#   ./init.sh                       选择初始化的客户端，直接回车默认两个都安装
#   ./init.sh --claude              初始化 Claude Code 并检查 Slack MCP
#   ./init.sh --codex               初始化 Codex CLI 并安装用户级 hooks
#   ./init.sh --link URL [DIR]      写入两个客户端共用的 .keqing-ts，DIR 默认当前目录
#   ./init.sh --check-claude [DIR]  用 Claude 通知子进程核对 Slack 账号和目标 thread 的读取权限
#   ./init.sh --check-codex [DIR]   检查项目链接、Codex hooks 和 Slack 插件连接
#   ./init.sh --test-claude [DIR]   通过 Claude Code 向目标 thread 发一条测试消息
#   ./init.sh --test-codex [DIR]    通过 Codex CLI 向目标 thread 发一条测试消息
#   ./init.sh --check               兼容旧版，仅通过 Claude 子进程读取 Slack 本人账号
#   ./init.sh --uninstall           移除 shell 片段和 Keqing 的 Codex hooks，保留项目链接
set -euo pipefail

KEQING_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
info() { printf '[Keqing] %s\n' "$*"; }
warn() { printf '[Keqing] ⚠️  %s\n' "$*" >&2; }
die()  { printf '[Keqing] ❌ %s\n' "$*" >&2; exit 1; }
usage() { sed -n '/^#/!q; /^#   /s/^# //p' "${BASH_SOURCE[0]}"; }

update_shell() {
  python3 "$KEQING_HOME/keqing.py" shell "$1" "$HOME/.bashrc"
  if [ -f "$HOME/.zshrc" ] || [ "${SHELL:-}" = zsh ] || [[ "${SHELL:-}" == */zsh ]]; then
    python3 "$KEQING_HOME/keqing.py" shell "$1" "$HOME/.zshrc"
  fi
}

install_clients() {
  local selection="$1"
  if [ "$selection" != claude ]; then
    command -v codex >/dev/null || warn "未找到 codex，启动前请先安装 Codex CLI"
    python3 "$KEQING_HOME/keqing_codex.py" install
  fi
  update_shell "$selection"
  if [ "$selection" != codex ]; then
    if command -v claude >/dev/null; then
      info "检查 Claude Code 的 Slack MCP，最多等待 30 秒"
      python3 "$KEQING_HOME/keqing_claude.py" check || warn "请检查 Claude Code 的 Slack 插件和授权"
    else
      warn "未找到 claude，启动前请先安装 Claude Code"
    fi
  fi

  info "初始化完成，请保留 $KEQING_HOME 目录。"
  echo '  source ~/.bashrc     # Zsh 用 source ~/.zshrc，或新开一个终端'
  echo "  ./init.sh --link '<Slack 消息链接>' ~/project1    # 已有 .keqing-ts 可跳过"
  if [ "$selection" != codex ]; then
    echo '  ./init.sh --check-claude ~/project1'
    echo '  cd ~/project1 && claude --enable-keqing'
    echo '  claude --enable-keqing --listen-on-slack 600  # 可选，默认 600 秒，最少 60 秒'
  fi
  if [ "$selection" != claude ]; then
    echo '  ./init.sh --check-codex ~/project1'
    echo '  cd ~/project1 && codex --enable-keqing'
    echo '  在 Codex 的 /hooks 中检查并信任 Keqing 的 Stop 和 PermissionRequest。'
    echo '  如需接收本人的 Slack 回复，还需信任 UserPromptSubmit，并用以下命令启动'
    echo '  codex --enable-keqing --listen-on-slack 600  # 单位为秒，默认 600，最少 60'
  fi
  echo '  启用后默认发送本轮回复正文。普通启动不会发消息。'
}

choose_clients() {
  local choice
  printf '%s\n' '选择要初始化的客户端' '  1) Claude Code' '  2) Codex CLI' '  3) 两者都初始化（默认）'
  while true; do
    printf '请选择 [3] '
    if ! IFS= read -r choice; then
      printf '\n'
      choice="${choice:-3}"
    fi
    case "$choice" in
      1|claude|Claude) install_clients claude; return ;;
      2|codex|Codex)   install_clients codex; return ;;
      3|both|all|"")   install_clients both; return ;;
      *) warn "请输入 1、2 或 3"; [ -t 0 ] || return 1 ;;
    esac
  done
}

case "${1:-}" in -h|--help) usage; exit 0 ;; esac
command -v python3 >/dev/null || die "需要 python3"
python3 -c 'import sys; sys.exit(sys.version_info < (3, 7))' || die "需要 python3 >= 3.7"

case "${1:-}" in
  "")             choose_clients ;;
  --claude|--codex) install_clients "${1#--}" ;;
  --check-claude|--test-claude|--check-codex|--test-codex)
    action="${1#--}"
    python3 "$KEQING_HOME/keqing_${action#*-}.py" "${action%%-*}" "${2:-.}" ;;
  --link)         [ -n "${2:-}" ] || die "用法: $0 --link '<Slack 链接>' [DIR]"
                  python3 "$KEQING_HOME/keqing.py" set "$2" "${3:-.}" ;;
  --check)        python3 "$KEQING_HOME/keqing_claude.py" check ;;
  --uninstall)    python3 "$KEQING_HOME/keqing_codex.py" uninstall
                  update_shell uninstall
                  info "已卸载。请新开终端。项目链接和 Slack 插件已保留。" ;;
  *)              usage; exit 1 ;;
esac
