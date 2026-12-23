#!/usr/bin/env bash
# Brightness keys: laptop backlight via Noctalia, external DDC via ddcutil.
#
# Nyxuri keeps Noctalia [brightness] enable_ddcutil = false so the shell
# does not scan I2C at startup (NVIDIA hang). Internal panels also do not
# speak DDC/CI, so the old niri bind (`ddcutil setvcp 10 ± 10`) was a no-op
# on laptops. This script restores both paths without turning DDC discovery
# back on inside Noctalia.
#
# 2026-12-07 补：Noctalia IPC 没起来/没响应时，内屏退回 brightnessctl（±5%），
# 不再出现「按了亮度键一点反应都没有」。抄自上游 Nyxuri 的同名脚本。

set -uo pipefail

dir="${1:-}"
case "$dir" in
    up|down) ;;
    *)
        printf 'usage: niri-brightness.sh up|down\n' >&2
        exit 2
        ;;
esac

# --- 1. 先让 Noctalia 干（内屏背光、外接屏都在它那儿）----------------------
noctalia_ok=false
if command -v noctalia >/dev/null 2>&1; then
    if noctalia msg "brightness-${dir}" 2>/dev/null; then
        noctalia_ok=true
    fi
fi

# --- 2. 判断这块屏是内屏还是外接 -----------------------------------------
connector=""
if command -v niri >/dev/null 2>&1; then
    connector="$(niri msg focused-output 2>/dev/null | sed -n '1s/.*(\([^)]*\))$/\1/p')"
fi

backlight_dir="${NYXURI_BACKLIGHT_DIR:-${NYXNIRI_BACKLIGHT_DIR:-/sys/class/backlight}}"
has_backlight=false
if [ -d "$backlight_dir" ]; then
    for dev in "$backlight_dir"/*; do
        if [ -e "$dev" ]; then
            has_backlight=true
            break
        fi
    done
fi

is_internal=false
case "$connector" in
    eDP-*|LVDS-*|DSI-*)
        is_internal=true
        ;;
    "")
        # Unknown connector on a machine that already has a sysfs backlight: treat
        # as internal so NVIDIA laptops do not hit an I2C timeout on every keypress.
        if [ "$has_backlight" = true ]; then
            is_internal=true
        fi
        ;;
esac

# --- 3. 内屏：Noctalia 没接管就退回 brightnessctl --------------------------
if [ "$is_internal" = true ]; then
    if [ "$noctalia_ok" = false ] && command -v brightnessctl >/dev/null 2>&1; then
        if [ "$dir" = up ]; then
            brightnessctl set 5%+ >/dev/null 2>&1 || true
        else
            brightnessctl set 5%- >/dev/null 2>&1 || true
        fi
    fi
    exit 0
fi

# --- 4. 外接屏：Noctalia 自己开了 DDC 就别重复调 ---------------------------
noctalia_ddc=false
conf="${XDG_CONFIG_HOME:-$HOME/.config}/noctalia/noctalia-config.toml"
if [ -f "$conf" ] && grep -E '^[[:space:]]*enable_ddcutil[[:space:]]*=[[:space:]]*true\b' "$conf" >/dev/null 2>&1; then
    noctalia_ddc=true
fi
if [ "$noctalia_ddc" = true ]; then
    exit 0
fi

if ! command -v ddcutil >/dev/null 2>&1; then
    exit 0
fi

if [ "$dir" = up ]; then
    ddcutil setvcp 10 + 10 >/dev/null 2>&1 || true
else
    ddcutil setvcp 10 - 10 >/dev/null 2>&1 || true
fi
