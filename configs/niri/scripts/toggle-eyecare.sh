#!/bin/bash
# ==============================================================================
# toggle-eyecare.sh —— 护眼模式开关 + 色温调节（Nyxuri 血统，本地改）
#
#   toggle-eyecare.sh                切换开/关
#   toggle-eyecare.sh on|off         显式开 / 关
#   toggle-eyecare.sh set-temp 4200  设成 4200K（最暖 1000，最冷 10000）
#   toggle-eyecare.sh --sync         开机时对齐状态（niri spawn-at-startup 调）
#
# 视觉部分：effects.kdl 指向 __forms__/effects/ 里的某个形态
#   eyecare.kdl     护眼：不透明、关毛玻璃
#   关掉护眼时回到「你上次选的形态」（normal / xray-blur，记在 .effects-form），
#   默认 normal.kdl
#
# 色温：wlsunset 管；温度记在 ~/.config/niri/eyecare_temp，缺省 5500K
# ==============================================================================
# shellcheck disable=SC2317  # commands invoked via ||/&& intentional control flow
set -uo pipefail

# Serialize rapid toggles and startup sync.
exec 9> "${XDG_RUNTIME_DIR:-/tmp}/nyxuri-${UID}-eyecare.lock"
flock -w 5 9 || exit 1

NIRI_DIR="$HOME/.config/niri"
FORMS_DIR="$NIRI_DIR/__forms__/effects"
EFFECTS_LINK="$NIRI_DIR/effects.kdl"
EYECARE_EFFECTS="$FORMS_DIR/eyecare.kdl"
NORMAL_EFFECTS="$FORMS_DIR/normal.kdl"
FORM_STATE="$NIRI_DIR/.effects-form"
TEMP_FILE="$NIRI_DIR/eyecare_temp"

# 色温：环境变量 > 状态文件 > 5500K
EYECARE_TEMP="${NYXURI_EYECARE_TEMP:-5500}"
if [ -f "$TEMP_FILE" ]; then
    read -r FILE_TEMP < "$TEMP_FILE" 2>/dev/null || true
    if [[ "${FILE_TEMP:-}" =~ ^[0-9]+$ ]] && [ "$FILE_TEMP" -ge 1000 ] && [ "$FILE_TEMP" -le 10000 ]; then
        EYECARE_TEMP="$FILE_TEMP"
    fi
fi

LOG_FILE="${XDG_RUNTIME_DIR:-/tmp}/nyxuri-eyecare.log"

HAS_NOCTALIA=false
if command -v noctalia >/dev/null 2>&1; then
    HAS_NOCTALIA=true
fi

reload_niri() {
    command -v niri >/dev/null 2>&1 || return 0
    if ! niri msg action load-config-file >>"$LOG_FILE" 2>&1; then
        sleep 0.2
        niri msg action load-config-file >>"$LOG_FILE" 2>&1 || true
    fi
}

# 指向指定的 effects 形态（传绝对路径），并让 niri 立刻吃进去
point_effects() {
    local target="$1"
    [ -e "$target" ] || { echo "$(date '+%F %T') [eyecare] 形态不存在: $target" >> "$LOG_FILE"; return 1; }
    ln -sfn "$target" "$EFFECTS_LINK"
    if [ "$(readlink "$EFFECTS_LINK" 2>/dev/null)" != "$target" ]; then
        echo "$(date '+%F %T') [eyecare] symlink swap failed (target=$target)" >> "$LOG_FILE"
    fi
    reload_niri
}

# 关护眼时该切回哪个形态：状态文件里记的 > normal
restore_target() {
    local saved=""
    [ -f "$FORM_STATE" ] && read -r saved < "$FORM_STATE" 2>/dev/null || true
    if [ -n "${saved:-}" ] && [ -e "$saved" ] && [ "$saved" != "$EYECARE_EFFECTS" ]; then
        echo "$saved"
    else
        echo "$NORMAL_EFFECTS"
    fi
}

start_wlsunset() {
    pkill -x wlsunset 2>/dev/null || true
    if command -v wlsunset >/dev/null 2>&1; then
        sleep 0.05
        nohup wlsunset -T 6500 -t "$EYECARE_TEMP" -d 0.3 -S 00:00 -s 00:00 >/dev/null 2>&1 9>&- &
    fi
}

stop_wlsunset() {
    pkill -x wlsunset 2>/dev/null || true
}

release_gamma_lock() {
    if [ "$HAS_NOCTALIA" = "true" ]; then
        noctalia msg nightlight-disable 2>/dev/null || true
    fi
}

is_on() {
    [ "$(readlink "$EFFECTS_LINK" 2>/dev/null)" = "$EYECARE_EFFECTS" ]
}

# --- 开机对齐：只认 effects.kdl 现在指着谁，不顺带切换 ---------------------
if [ "${1:-}" = "--sync" ]; then
    link_target="$(readlink "$EFFECTS_LINK" 2>/dev/null || true)"
    if [ "$link_target" != "$EYECARE_EFFECTS" ]; then
        # 指向的不是护眼形态：可能是 normal / xray-blur / 文件丢了
        if [ -z "$link_target" ] || [ ! -e "$link_target" ]; then
            ln -sfn "$NORMAL_EFFECTS" "$EFFECTS_LINK"
            reload_niri
            echo "$(date '+%F %T') [eyecare] healed broken effects.kdl -> normal" >> "$LOG_FILE"
        fi
        stop_wlsunset
    else
        release_gamma_lock
        start_wlsunset
    fi
    exit 0
fi

ACTION="${1:-toggle}"

# --- set-temp：只改温度，不碰开关 ------------------------------------------
if [ "$ACTION" = "set-temp" ]; then
    NEW_TEMP="${2:-}"
    if [[ ! "$NEW_TEMP" =~ ^[0-9]+$ ]] || [ "$NEW_TEMP" -lt 1000 ] || [ "$NEW_TEMP" -gt 10000 ]; then
        echo "用法: $0 set-temp <1000-10000>" >&2
        exit 2
    fi
    echo "$NEW_TEMP" > "$TEMP_FILE"
    EYECARE_TEMP="$NEW_TEMP"
    if is_on; then
        start_wlsunset
        notify-send -t 1500 "Eye Care : ${NEW_TEMP}K"
    else
        notify-send -t 1500 "Eye Care 色温已存 : ${NEW_TEMP}K（开护眼时生效）"
    fi
    exit 0
fi

# --- on / off / toggle -----------------------------------------------------
CURRENTLY_ON=false
is_on && CURRENTLY_ON=true

case "$ACTION" in
    toggle)
        if [ "$CURRENTLY_ON" = true ]; then ACTION=off; else ACTION=on; fi
        ;;
    on|off) ;;
    *)
        echo "用法: $0 [toggle|on|off|set-temp <K>|--sync]" >&2
        exit 2
        ;;
esac

if [ "$ACTION" = "off" ] && [ "$CURRENTLY_ON" = false ]; then
    exit 0
fi
if [ "$ACTION" = "on" ] && [ "$CURRENTLY_ON" = true ]; then
    # 已经是开的，只把色温对齐一下（set-temp 改过之后）
    start_wlsunset
    exit 0
fi

if [ "$ACTION" = "on" ]; then
    # 记住当前形态，方便关掉时回来（xray-blur 这类不要丢）
    cur="$(readlink "$EFFECTS_LINK" 2>/dev/null || true)"
    if [ -n "$cur" ] && [ -e "$cur" ] && [ "$cur" != "$EYECARE_EFFECTS" ]; then
        printf '%s' "$cur" > "$FORM_STATE"
    fi
    release_gamma_lock
    point_effects "$EYECARE_EFFECTS"
    start_wlsunset
    notify-send -t 2000 "Eye Care : On (${EYECARE_TEMP}K)"
else
    stop_wlsunset
    point_effects "$(restore_target)"
    notify-send -t 2000 "Eye Care : Off"
fi
