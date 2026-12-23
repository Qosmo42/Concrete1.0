#!/usr/bin/env bash
# ==============================================================================
# glitch extras installer / uninstaller (Arch-based systems)
#
# Installs the personal extras that live outside Nyxuri's config deploy:
# helper scripts in extras/bin/, the nvim desktop entry, the local pkg-center
# Noctalia plugin, and optionally tmux/yazi configs, the Noctalia settings
# snapshot and the pkg-center polkit rule.
#
# Every target is recorded in a manifest before it is touched; an existing
# target is moved into a backup directory first. `uninstall` restores those
# backups (or removes targets the installer created) and undoes the Noctalia
# plugin source/enable steps it owns.
# ==============================================================================

set -euo pipefail

RED=$'\033[1;31m'; GRN=$'\033[1;32m'; YEL=$'\033[1;33m'; BLU=$'\033[1;34m'; OFF=$'\033[0m'

_zh() { [[ "${LANG:-}${LC_ALL:-}" == *zh* ]]; }
say() { if _zh; then printf '%s' "$1"; else printf '%s' "${2:-$1}"; fi; }
info() { printf '%s:: %s%s\n' "$BLU" "$(say "$1" "${2:-$1}")" "$OFF"; }
ok() { printf '%s[✓] %s%s\n' "$GRN" "$(say "$1" "${2:-$1}")" "$OFF"; }
warn() { printf '%s[!] %s%s\n' "$YEL" "$(say "$1" "${2:-$1}")" "$OFF" >&2; }
die() { printf '%s[✗] %s%s\n' "$RED" "$(say "$1" "${2:-$1}")" "$OFF" >&2; exit 1; }

SCRIPT_PATH="$(readlink -f "${BASH_SOURCE[0]}" 2>/dev/null || printf '%s' "${BASH_SOURCE[0]}")"
EXTRAS_DIR="$(cd -- "$(dirname -- "$SCRIPT_PATH")" && pwd)"

HOME_DIR="${HOME:?HOME is not set}"
STATE_ROOT="${XDG_STATE_HOME:-$HOME_DIR/.local/state}"
STATE_DIR="$STATE_ROOT/glitch-extras"
MANIFEST="$STATE_DIR/manifest.tsv"
BACKUP_DIR="$STATE_DIR/backup"
ADDED_SOURCE_FILE="$STATE_DIR/added-source"
NOCTALIA_SETTINGS="${NOCTALIA_SETTINGS:-$STATE_ROOT/noctalia/settings.toml}"
NOCTALIA_PLUGINS_DIR="${NOCTALIA_PLUGINS_DIR:-$HOME_DIR/Projects/noctalia-plugins}"
NOCTALIA_BIN="${NOCTALIA_BIN:-noctalia}"
POLKIT_TARGET="/etc/polkit-1/rules.d/49-pkg-center-pacman.rules"

declare -A TARGET_BACKUP=()
declare -A TARGET_ROOT=()

usage() {
    if _zh; then
        cat <<'EOF'
用法: ./extras/install.sh [命令] [选项]

命令:
  install     安装 extras（默认）
  uninstall   按记录卸载并还原安装前的备份
  status      查看已记录的安装项
  help        显示本帮助

install 选项:
  --with-configs    同时安装 tmux / yazi 配置
  --with-settings   同时应用 extras/noctalia/settings.toml 快照
  --with-polkit     同时安装 pkg-center 的 polkit 规则（需要 sudo）
  --all             等于上面三个选项全开

默认只安装核心部分：辅助脚本、nvim 桌面项、本地 pkg-center 插件，
并尝试通过 Noctalia IPC 注册本地插件源、启用插件。
已有的文件会先备份到 ~/.local/state/glitch-extras/backup/，
uninstall 时原样恢复；安装过程中创建的文件会被删除。

环境变量:
  NOCTALIA_PLUGINS_DIR  本地插件源目录（默认 ~/Projects/noctalia-plugins）
  NOCTALIA_BIN          noctalia 可执行文件（默认 noctalia）
EOF
    else
        cat <<'EOF'
Usage: ./extras/install.sh [command] [options]

Commands:
  install     install extras (default)
  uninstall   remove recorded targets and restore backed-up originals
  status      show recorded install entries
  help        show this help

install options:
  --with-configs    also install tmux / yazi configs
  --with-settings   also apply the extras/noctalia/settings.toml snapshot
  --with-polkit     also install the pkg-center polkit rule (requires sudo)
  --all             enable the three options above

The default install covers the core extras: helper scripts, the nvim desktop
entry and the local pkg-center plugin, and tries to register/enable the plugin
through Noctalia IPC. Existing files are backed up under
~/.local/state/glitch-extras/backup/ first, uninstall restores them, and files
created by the installer are removed.

Environment:
  NOCTALIA_PLUGINS_DIR  local plugin source directory (default ~/Projects/noctalia-plugins)
  NOCTALIA_BIN          noctalia executable (default noctalia)
EOF
    fi
}

manifest_has() {
    [[ -n "${TARGET_BACKUP[$1]+x}" ]]
}

load_manifest() {
    TARGET_BACKUP=()
    TARGET_ROOT=()
    [ -f "$MANIFEST" ] || return 0
    local target backup rootflag
    while IFS=$'\t' read -r target backup rootflag; do
        [ -n "$target" ] || continue
        TARGET_BACKUP["$target"]="${backup:--}"
        TARGET_ROOT["$target"]="${rootflag:-0}"
    done < "$MANIFEST"
}

save_manifest() {
    mkdir -p "$STATE_DIR"
    local tmp target
    tmp=$(mktemp "$STATE_DIR/.manifest.XXXXXX")
    for target in "${!TARGET_BACKUP[@]}"; do
        printf '%s\t%s\t%s\n' "$target" "${TARGET_BACKUP[$target]}" "${TARGET_ROOT[$target]}"
    done | LC_ALL=C sort > "$tmp"
    mv -f -- "$tmp" "$MANIFEST"
}

backup_path_for() {
    local target="$1"
    if [[ "$target" == "$HOME_DIR/"* ]]; then
        printf '%s/home/%s' "$BACKUP_DIR" "${target#"$HOME_DIR/"}"
    else
        printf '%s/root%s' "$BACKUP_DIR" "$target"
    fi
}

run_root() {
    command -v sudo >/dev/null 2>&1 || die "需要 sudo 才能操作系统路径 / sudo is required for system paths"
    sudo "$@"
}

render_template() {
    local src="$1"
    local home_esc
    home_esc=$(printf '%s' "$HOME_DIR" | sed 's/[&|]/\\&/g')
    sed "s|/home/user|$home_esc|g" "$src"
}

# Record target in the manifest and get it out of the way before installing.
prepare_target() {
    local target="$1" rootflag="$2"
    if manifest_has "$target"; then
        if [[ "${TARGET_ROOT[$target]}" == 1 ]]; then
            run_root rm -rf -- "$target"
        else
            rm -rf -- "$target"
        fi
        return 0
    fi

    local backup="-" exists=0
    if [[ "$rootflag" == 1 ]]; then
        if run_root test -e "$target" || run_root test -L "$target"; then
            exists=1
        fi
    elif [ -e "$target" ] || [ -L "$target" ]; then
        exists=1
    fi
    if [ "$exists" = 1 ]; then
        backup="$(backup_path_for "$target")"
        mkdir -p -- "$(dirname -- "$backup")"
        rm -rf -- "$backup"
        if [[ "$rootflag" == 1 ]]; then
            run_root cp -a -- "$target" "$backup"
        else
            mv -- "$target" "$backup"
        fi
    fi
    TARGET_BACKUP["$target"]="$backup"
    TARGET_ROOT["$target"]="$rootflag"
    save_manifest
}

install_plain() {
    local src="$1" target="$2" mode="$3"
    prepare_target "$target" 0
    install -Dm"$mode" -- "$src" "$target"
    ok "已安装 $target" "installed $target"
}

install_rendered() {
    local src="$1" target="$2" mode="$3"
    prepare_target "$target" 0
    local dir tmp
    dir=$(dirname -- "$target")
    mkdir -p -- "$dir"
    tmp=$(mktemp "$dir/.glitch-extras.XXXXXX")
    render_template "$src" > "$tmp"
    chmod "$mode" "$tmp"
    mv -f -- "$tmp" "$target"
    ok "已安装 $target" "installed $target"
}

install_tree() {
    local src="$1" target="$2"
    prepare_target "$target" 0
    mkdir -p -- "$(dirname -- "$target")"
    cp -a -- "$src" "$target"
    ok "已安装 $target" "installed $target"
}

install_polkit() {
    local src="$1"
    command -v sudo >/dev/null 2>&1 || die "需要 sudo 才能安装 polkit 规则 / sudo is required for the polkit rule"
    prepare_target "$POLKIT_TARGET" 1
    run_root install -Dm644 -- "$src" "$POLKIT_TARGET"
    ok "已安装 $POLKIT_TARGET" "installed $POLKIT_TARGET"
}

noctalia_ready() {
    command -v "$NOCTALIA_BIN" >/dev/null 2>&1 || return 1
    timeout 3 "$NOCTALIA_BIN" msg plugins source list >/dev/null 2>&1
}

setup_plugin_ipc() {
    if ! noctalia_ready; then
        warn "未检测到运行中的 Noctalia；插件源和启用状态需重启后手动设置" \
             "Noctalia is not running; set up the plugin source/enable state after it starts"
        printf '  %s\n' "$NOCTALIA_BIN msg plugins source add local path \"$NOCTALIA_PLUGINS_DIR\""
        printf '  %s\n' "$NOCTALIA_BIN msg plugins enable steven/pkg-center"
        return 0
    fi

    local list="" line name rest kind loc
    list=$(timeout 3 "$NOCTALIA_BIN" msg plugins source list 2>/dev/null || true)
    local source_name="" name_taken=0
    while IFS= read -r line; do
        [ -n "$line" ] || continue
        name="${line%% *}"
        rest="${line#* }"
        kind="${rest%% *}"
        loc="${rest#* }"
        if [ "$kind" = "path" ] && [ "$loc" = "$NOCTALIA_PLUGINS_DIR" ]; then
            source_name="$name"
        fi
        if [ "$name" = "local" ]; then
            name_taken=1
        fi
    done <<< "$list"

    if [ -z "$source_name" ]; then
        source_name="local"
        if [ "$name_taken" = 1 ]; then
            source_name="glitch-local"
        fi
        if timeout 3 "$NOCTALIA_BIN" msg plugins source add "$source_name" path "$NOCTALIA_PLUGINS_DIR" >/dev/null 2>&1; then
            printf '%s\n' "$source_name" > "$ADDED_SOURCE_FILE"
            ok "已注册本地插件源 $source_name" "registered local plugin source $source_name"
        else
            warn "注册本地插件源失败，可手动执行:" "Failed to register the local plugin source; run manually:"
            printf '  %s\n' "$NOCTALIA_BIN msg plugins source add \"$source_name\" path \"$NOCTALIA_PLUGINS_DIR\""
        fi
    fi

    if timeout 3 "$NOCTALIA_BIN" msg plugins enable steven/pkg-center >/dev/null 2>&1; then
        ok "已启用插件 steven/pkg-center" "enabled plugin steven/pkg-center"
    else
        warn "启用插件失败，可手动执行:" "Failed to enable the plugin; run manually:"
        printf '  %s\n' "$NOCTALIA_BIN msg plugins enable steven/pkg-center"
    fi
}

cleanup_plugin_ipc() {
    command -v "$NOCTALIA_BIN" >/dev/null 2>&1 || return 0
    timeout 3 "$NOCTALIA_BIN" msg plugins source list >/dev/null 2>&1 || return 0

    if timeout 3 "$NOCTALIA_BIN" msg plugins disable steven/pkg-center >/dev/null 2>&1; then
        ok "已停用插件 steven/pkg-center" "disabled plugin steven/pkg-center"
    fi

    if [ -f "$ADDED_SOURCE_FILE" ]; then
        local source_name
        source_name=$(cat -- "$ADDED_SOURCE_FILE")
        if [ -n "$source_name" ]; then
            if timeout 3 "$NOCTALIA_BIN" msg plugins source remove "$source_name" >/dev/null 2>&1; then
                ok "已移除本地插件源 $source_name" "removed local plugin source $source_name"
            else
                warn "移除本地插件源失败: $source_name" "Failed to remove local plugin source: $source_name"
            fi
        fi
    fi
}

cmd_install() {
    local with_configs=0 with_settings=0 with_polkit=0
    local arg
    for arg in "$@"; do
        case "$arg" in
            --with-configs) with_configs=1 ;;
            --with-settings) with_settings=1 ;;
            --with-polkit) with_polkit=1 ;;
            --all) with_configs=1; with_settings=1; with_polkit=1 ;;
            -h|--help) usage; return 0 ;;
            *) die "未知选项: $arg（试试 --help）" "Unknown option: $arg (try --help)" ;;
        esac
    done

    mkdir -p -- "$STATE_DIR"
    chmod 700 -- "$STATE_DIR" 2>/dev/null || true
    load_manifest
    info "安装 glitch extras -> $HOME_DIR" "Installing glitch extras -> $HOME_DIR"

    local f
    for f in mpvpaper-autopause record-toggle kitty-smart-paste kitty welcome ocr; do
        install_plain "$EXTRAS_DIR/bin/$f" "$HOME_DIR/bin/$f" 755
    done
    install_plain "$EXTRAS_DIR/bin/glitch-focus-accent" "$HOME_DIR/.local/bin/glitch-focus-accent" 755
    install_plain "$EXTRAS_DIR/bin/nvim-open" "$HOME_DIR/.local/bin/nvim-open" 755
    install_rendered "$EXTRAS_DIR/applications/nvim-remote.desktop" \
        "$HOME_DIR/.local/share/applications/nvim-remote.desktop" 644
    install_tree "$EXTRAS_DIR/local-plugins/pkg-center" "$NOCTALIA_PLUGINS_DIR/pkg-center"

    if [ "$with_configs" = 1 ]; then
        install_rendered "$EXTRAS_DIR/config/tmux/tmux.conf" \
            "$HOME_DIR/.config/tmux/tmux.conf" 644
        install_plain "$EXTRAS_DIR/config/tmux/themes/noctalia.conf" \
            "$HOME_DIR/.config/tmux/themes/noctalia.conf" 644
        for f in yazi.toml keymap.toml init.lua package.toml theme.toml; do
            install_plain "$EXTRAS_DIR/config/yazi/$f" "$HOME_DIR/.config/yazi/$f" 644
        done
    fi

    if [ "$with_settings" = 1 ]; then
        install_rendered "$EXTRAS_DIR/noctalia/settings.toml" "$NOCTALIA_SETTINGS" 644
        warn "已写入 Noctalia settings 快照，重启 Noctalia 后生效" \
             "Noctalia settings snapshot written; restart Noctalia to apply it"
    fi

    if [ "$with_polkit" = 1 ]; then
        install_polkit "$EXTRAS_DIR/local-plugins/pkg-center/polkit/49-pkg-center-pacman.rules"
    fi

    setup_plugin_ipc
    ok "extras 安装完成" "extras installed"
}

cmd_uninstall() {
    if [ "$#" -gt 0 ]; then
        case "$1" in
            -h|--help) usage; return 0 ;;
            *) die "未知选项: $1（试试 --help）" "Unknown option: $1 (try --help)" ;;
        esac
    fi
    load_manifest
    if [ "${#TARGET_BACKUP[@]}" -eq 0 ]; then
        info "没有找到安装记录，无需卸载" "No install manifest found; nothing to uninstall"
        return 0
    fi

    info "卸载 glitch extras" "Uninstalling glitch extras"
    local failed=0 plugin_removed=0
    local target backup rootflag
    while IFS=$'\t' read -r target backup rootflag; do
        [ -n "$target" ] || continue
        if [[ "$target" == */pkg-center ]]; then
            plugin_removed=1
        fi

        if [ "$rootflag" = "1" ]; then
            if ! run_root rm -rf -- "$target"; then
                warn "卸载失败: $target" "Failed to remove: $target"
                failed=1
                continue
            fi
            if [ "$backup" != "-" ] && [ -n "$backup" ] && { [ -e "$backup" ] || [ -L "$backup" ]; }; then
                if ! run_root mkdir -p -- "$(dirname -- "$target")" \
                    || ! run_root cp -a -- "$backup" "$target" \
                    || ! run_root rm -rf -- "$backup"; then
                    warn "还原失败: $target" "Failed to restore: $target"
                    failed=1
                    continue
                fi
            fi
        else
            rm -rf -- "$target"
            if [ "$backup" != "-" ] && [ -n "$backup" ] && { [ -e "$backup" ] || [ -L "$backup" ]; }; then
                mkdir -p -- "$(dirname -- "$target")"
                if ! mv -- "$backup" "$target"; then
                    warn "还原失败: $target" "Failed to restore: $target"
                    failed=1
                    continue
                fi
            fi
        fi
        ok "已移除 $target" "removed $target"
    done < "$MANIFEST"

    if [ "$plugin_removed" = 1 ]; then
        cleanup_plugin_ipc
    fi

    if [ "$failed" != 0 ]; then
        warn "部分路径未能卸载，manifest 已保留，可修复后重试" \
             "Some paths failed to uninstall; manifest kept for a retry"
        return 1
    fi

    rm -rf -- "$STATE_DIR"
    ok "extras 卸载完成" "extras uninstalled"
}

cmd_status() {
    if [ "$#" -gt 0 ]; then
        case "$1" in
            -h|--help) usage; return 0 ;;
            *) die "未知选项: $1（试试 --help）" "Unknown option: $1 (try --help)" ;;
        esac
    fi
    load_manifest
    if [ "${#TARGET_BACKUP[@]}" -eq 0 ]; then
        info "extras 未安装（没有 manifest）" "extras not installed (no manifest)"
        return 0
    fi
    local target backup rootflag
    while IFS=$'\t' read -r target backup rootflag; do
        [ -n "$target" ] || continue
        if [ "$rootflag" = "1" ]; then
            if [ -e "$target" ] || [ -L "$target" ]; then
                printf '  [✓] %s\n' "$target"
            else
                printf '  [ ] %s (sudo)\n' "$target"
            fi
        elif [ -e "$target" ] || [ -L "$target" ]; then
            printf '  [✓] %s\n' "$target"
        else
            printf '  [ ] %s\n' "$target"
        fi
    done < "$MANIFEST"
    if [ -f "$ADDED_SOURCE_FILE" ]; then
        printf '  %s\n' "$(say "本地插件源（由脚本添加）: $(cat -- "$ADDED_SOURCE_FILE")" \
            "local plugin source added by installer: $(cat -- "$ADDED_SOURCE_FILE")")"
    fi
}

main() {
    local mode="install"
    case "${1:-}" in
        "") mode="install" ;;
        install) mode="install"; shift ;;
        uninstall) mode="uninstall"; shift ;;
        status) mode="status"; shift ;;
        help|-h|--help) usage; return 0 ;;
        --*) mode="install" ;;
        *) die "未知命令: $1（试试 --help）" "Unknown command: $1 (try --help)" ;;
    esac

    if [ "$(id -u)" -eq 0 ]; then
        die "不要以 root 运行，请用普通用户执行" "Do not run as root; run as your normal user"
    fi

    case "$mode" in
        install) cmd_install "$@" ;;
        uninstall) cmd_uninstall "$@" ;;
        status) cmd_status "$@" ;;
    esac
}

main "$@"
