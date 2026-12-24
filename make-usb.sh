#!/usr/bin/env bash
# Write the ISO to a USB stick (Linux) and create a "WIPEREPORTS" exFAT partition in the remaining space,
# so the erase tool can save PDF reports on the same stick and you can read them on any PC.
#   sudo ./make-usb.sh scrub.iso /dev/sdX [--no-reports-partition]
set -euo pipefail
ISO="${1:-}"; DEV="${2:-}"; NOREP="${3:-}"
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ -f "$ISO" ] && [ -b "$DEV" ] || { echo "usage: $0 scrub.iso /dev/sdX [--no-reports-partition]"; exit 1; }
[ "$(lsblk -dno TYPE "$DEV")" = disk ] || { echo "$DEV is not a whole disk"; exit 1; }
if [ "$(lsblk -dno RM "$DEV")" != 1 ] && [ "${FORCE:-0}" != 1 ]; then
  echo "$DEV is not flagged removable. Refusing. (set FORCE=1 to override - double-check the device!)"; exit 1; fi
echo "About to ERASE $DEV and write $ISO:"; lsblk -o NAME,SIZE,MODEL,SERIAL "$DEV"
read -r -p "Type YES to continue: " a; [ "$a" = YES ] || exit 1
umount "${DEV}"* 2>/dev/null || true
dd if="$ISO" of="$DEV" bs=4M conv=fsync status=progress
sync
if [ "$NOREP" != "--no-reports-partition" ]; then
  command -v sgdisk >/dev/null && command -v mkfs.exfat >/dev/null || { echo "need gdisk and exfatprogs for the reports partition (apt install gdisk exfatprogs)"; exit 1; }
  sgdisk -e "$DEV" >/dev/null                       # move backup GPT to the true end of the stick
  sgdisk -n 0:0:0 -t 0:0700 -c 0:WIPEREPORTS "$DEV" >/dev/null
  partprobe "$DEV"; sleep 2
  PART="$(lsblk -lnpo NAME,PARTLABEL "$DEV" | awk '$2=="WIPEREPORTS"{print $1}')"
  mkfs.exfat -L WIPEREPORTS "$PART" >/dev/null
  echo "Reports partition: $PART (label WIPEREPORTS)"
fi
sync; echo "Done. Boot from $DEV (UEFI or legacy BIOS)."
