#!/bin/sh
# Read-only. Emit selected facts, never the USB tree, serials, or process list.
set -eu
[ "$#" -eq 0 ] || { echo "Usage: sh scripts/status.sh" >&2; exit 2; }
[ "$(uname -s)" = Darwin ] || { echo "Requires macOS" >&2; exit 1; }
export LC_ALL=C
printf 'macOS=%s arch=%s\n' "$(sw_vers -productVersion)" "$(uname -m)"
app='/Applications/DisplayLink Manager.app'
plist="$app/Contents/Info.plist"
if [ -r "$plist" ]; then
    version=$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$plist" 2>/dev/null || echo unknown)
    printf 'manager_version=%s\n' "$version"
else
    echo 'manager_version=unknown (not found in /Applications)'
fi
if /usr/bin/pgrep -u "$(id -u)" -x DisplayLinkUserAgent >/dev/null 2>&1; then
    echo 'user_agent=running'
else
    echo 'user_agent=not_observed'
fi
# Aggregate only USB vendor properties. An empty tree can mean a restricted session.
if tree=$(/usr/sbin/ioreg -p IOUSB -l -w0 2>/dev/null); then
    printf '%s\n' "$tree" | /usr/bin/awk '
        /"idVendor" = / {seen++}
        /"idVendor" = 6121[[:space:]]*$/ {matches++}
        END {if (!seen) print "usb_17e9=unknown"
             else if (matches) print "usb_17e9=observed"
             else print "usb_17e9=not_observed"}'
    unset tree
else
    echo 'usb_17e9=unknown'
fi
case "$(/usr/bin/defaults read com.displaylink.DisplayLinkUserAgent AppAutostart 2>/dev/null || true)" in
    1) echo 'autostart_preference=on' ;;
    0) echo 'autostart_preference=off' ;;
    *) echo 'autostart_preference=unknown' ;;
esac
echo 'screen_permission=unverified per_monitor_transport=unverified'
