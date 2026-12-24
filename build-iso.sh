#!/usr/bin/env bash
# Build the bootable Scrub ISO (BIOS + UEFI, UEFI Secure Boot capable).
# Run as root on an Ubuntu 22.04+/Debian 12+ x86_64 host with internet access:   sudo ./build-iso.sh
set -euo pipefail

SUITE="${SUITE:-noble}"                          # Ubuntu 24.04 LTS base
MIRROR="${MIRROR:-http://archive.ubuntu.com/ubuntu}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/build}"
OUT="${OUT:-$HERE/scrub.iso}"
LABEL="SCRUB"
CHROOT="$WORK/chroot"
ISO="$WORK/iso"

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }

echo "==> host build dependencies"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq -o Dpkg::Options::=--force-confold debootstrap xorriso squashfs-tools mtools dosfstools grub-pc-bin grub-efi-amd64-bin grub-common ubuntu-keyring >/dev/null


mark() { touch "$WORK/.done-$1"; }
done_p() { [ -e "$WORK/.done-$1" ]; }

cleanup() {
  for m in dev/pts dev proc sys run; do umount -lf "$CHROOT/$m" 2>/dev/null || true; done
}
trap cleanup EXIT

mount_chroot() {
  cleanup
  mount -t proc proc "$CHROOT/proc"; mount -t sysfs sys "$CHROOT/sys"
  mount --bind /dev "$CHROOT/dev"; mount -t devpts devpts "$CHROOT/dev/pts"; mount -t tmpfs tmpfs "$CHROOT/run"
  cp /etc/resolv.conf "$CHROOT/etc/resolv.conf"
}
chrootrun() { chroot "$CHROOT" /usr/bin/env -i HOME=/root PATH=/usr/sbin:/usr/bin:/sbin:/bin DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 "$@"; }

# The build is resumable: stages already completed are skipped (delete $WORK to start over).
# This also lets you run it in several shorter invocations:  ./build-iso.sh  (repeat until it prints "done").
mkdir -p "$WORK"

if ! done_p debootstrap; then
  echo "==> stage 1: debootstrap $SUITE"
  rm -rf "$CHROOT" "$ISO"; mkdir -p "$CHROOT" "$ISO"/{casper,boot/grub,.disk,EFI/BOOT}
  debootstrap --variant=minbase --arch=amd64 --components=main,universe --include=ca-certificates "$SUITE" "$CHROOT" "$MIRROR"
  cat > "$CHROOT/etc/apt/sources.list" <<EOS
deb $MIRROR $SUITE main universe
deb $MIRROR $SUITE-updates main universe
deb $MIRROR $SUITE-security main universe
EOS
  printf '#!/bin/sh\nexit 101\n' > "$CHROOT/usr/sbin/policy-rc.d"; chmod +x "$CHROOT/usr/sbin/policy-rc.d"
  mkdir -p "$CHROOT/etc/initramfs-tools/conf.d"; cp "$HERE/overlay/etc/initramfs-tools/conf.d/scrub.conf" "$CHROOT/etc/initramfs-tools/conf.d/"
  mark debootstrap
fi

if ! done_p kernel; then
  echo "==> stage 2: casper + kernel"
  mount_chroot
  chrootrun dpkg --configure -a || true
  chrootrun apt-get update -qq
  chrootrun apt-get install -y -qq -o Dpkg::Options::=--force-confold --no-install-recommends casper initramfs-tools zstd
  chrootrun apt-get install -y -qq -o Dpkg::Options::=--force-confold --no-install-recommends linux-image-generic
  mark kernel
fi

if ! done_p tools; then
  echo "==> stage 3: tools"
  mount_chroot
  chrootrun dpkg --configure -a || true
  chrootrun apt-get install -y -qq -o Dpkg::Options::=--force-confold --no-install-recommends \
    systemd-sysv udev kmod dbus login util-linux mount e2fsprogs dosfstools exfatprogs ntfs-3g \
    python3-minimal python3-reportlab tzdata kbd smartmontools hdparm nvme-cli pciutils usbutils dmidecode \
    less nano procps psmisc iproute2 shim-signed grub-efi-amd64-signed
  mark tools
fi

if ! done_p overlay; then
  echo "==> stage 4: overlay + initramfs"
  mount_chroot
  cp -a "$HERE/overlay/." "$CHROOT/"
  chrootrun ln -sf /dev/null /etc/systemd/system/getty@tty1.service      # tty1 belongs to scrub.service
  chrootrun systemctl enable scrub.service
  for u in apt-daily.timer apt-daily-upgrade.timer motd-news.timer systemd-timesyncd.service systemd-networkd-wait-online.service casper-md5check.service; do
    chrootrun ln -sf /dev/null /etc/systemd/system/$u
  done
  rm -f "$CHROOT/etc/machine-id"; : > "$CHROOT/etc/machine-id"
  chrootrun python3 -c "import zoneinfo, reportlab, curses; zoneinfo.ZoneInfo('Europe/Stockholm'); print('python deps ok')"
  chrootrun update-initramfs -u -k all
  chrootrun apt-get clean
  rm -rf "$CHROOT"/var/lib/apt/lists/* "$CHROOT"/tmp/* "$CHROOT"/root/.cache
  rm -f "$CHROOT/usr/sbin/policy-rc.d"; : > "$CHROOT/etc/resolv.conf"
  mark overlay
fi
cleanup

if ! done_p prune; then
  echo "==> stage 4b: prune firmware (keep display-driver firmware only; storage/USB drivers need none)"
  FW="$CHROOT/usr/lib/firmware"
  find "$FW" -mindepth 1 -maxdepth 1 ! -name amdgpu ! -name i915 ! -name xe ! -name radeon ! -name amd ! -name 'regulatory.db*' -exec rm -rf {} +
  rm -rf "$CHROOT"/usr/share/doc/* "$CHROOT"/usr/share/man/* "$CHROOT"/usr/share/locale/* 2>/dev/null || true
  mark prune
fi

if ! done_p squashfs; then
  echo "==> stage 5: squashfs"
  KVER="$(ls "$CHROOT/boot" | sed -n 's/^vmlinuz-//p' | sort -V | tail -1)"
  cp -L "$CHROOT/boot/vmlinuz-$KVER" "$ISO/casper/vmlinuz"
  cp -L "$CHROOT/boot/initrd.img-$KVER" "$ISO/casper/initrd"
  echo "$KVER" > "$WORK/kver"
  rm -f "$ISO/casper/filesystem.squashfs"
  mksquashfs "$CHROOT" "$ISO/casper/filesystem.squashfs" -noappend -comp zstd -Xcompression-level 15 -b 1M -no-xattrs -no-progress \
    -wildcards -e 'boot/initrd.img*' -e 'boot/vmlinuz*' >/dev/null
  du -sx --block-size=1 "$CHROOT" | cut -f1 > "$ISO/casper/filesystem.size"
  mark squashfs
fi

KVER="$(cat "$WORK/kver")"
SHIM="$CHROOT/usr/lib/shim/shimx64.efi.signed"; [ -e "$SHIM" ] || SHIM="$CHROOT/usr/lib/shim/shimx64.efi.signed.latest"
MM="$CHROOT/usr/lib/shim/mmx64.efi.signed"; [ -e "$MM" ] || MM="$CHROOT/usr/lib/shim/mmx64.efi"
GRUBSIGNED="$CHROOT/usr/lib/grub/x86_64-efi-signed/grubx64.efi.signed"
for f in "$SHIM" "$GRUBSIGNED"; do [ -e "$f" ] || { echo "missing $f"; exit 1; }; done
echo "Scrub $(date -u +%Y-%m-%d) ($SUITE, kernel $KVER)" > "$ISO/.disk/info"

echo "==> stage 6: bootloaders + ISO"
CMDLINE="boot=casper quiet noautologin systemd.gpt_auto=0 nvme_core.multipath=N nvme_core.default_ps_max_latency_us=0 loglevel=3"
cat > "$ISO/boot/grub/grub.cfg" <<EOG
set default=0
set timeout=5
set gfxpayload=keep
menuentry "Scrub - start tool" {
    linux /casper/vmlinuz $CMDLINE ---
    initrd /casper/initrd
}
menuentry "Scrub - safe graphics (nomodeset)" {
    linux /casper/vmlinuz $CMDLINE nomodeset ---
    initrd /casper/initrd
}
menuentry "Debug: serial console ttyS0 (root shell on serial)" {
    linux /casper/vmlinuz boot=casper noautologin systemd.gpt_auto=0 nvme_core.multipath=N console=tty0 console=ttyS0,115200 ---
    initrd /casper/initrd
}
EOG
# BIOS: modules + El Torito image (hybrid MBR boot code comes from boot_hybrid.img)
mkdir -p "$ISO/boot/grub/i386-pc" "$ISO/boot/grub/x86_64-efi"
cp /usr/lib/grub/i386-pc/*.mod /usr/lib/grub/i386-pc/*.lst "$ISO/boot/grub/i386-pc/" 2>/dev/null || true
grub-mkimage -O i386-pc-eltorito -p /boot/grub -o "$ISO/boot/grub/i386-pc/eltorito.img" \
  biosdisk iso9660 part_msdos part_gpt normal configfile search search_fs_file linux echo test ls cat
# UEFI (Secure Boot): Canonical-signed shim + signed GRUB in an ESP image
ESP="$WORK/efi.img"; rm -f "$ESP"; truncate -s 8M "$ESP"; mkfs.vfat -F 12 -n SCRUBEFI "$ESP" >/dev/null
STUB='search --no-floppy --set=root --file /.disk/info
set prefix=($root)/boot/grub
configfile $prefix/grub.cfg'
printf '%s\n' "$STUB" > "$WORK/stub.cfg"
mmd -i "$ESP" ::/EFI ::/EFI/BOOT ::/EFI/ubuntu ::/boot ::/boot/grub
mcopy -i "$ESP" "$SHIM" ::/EFI/BOOT/BOOTX64.EFI
mcopy -i "$ESP" "$GRUBSIGNED" ::/EFI/BOOT/grubx64.efi
[ -e "$MM" ] && mcopy -i "$ESP" "$MM" ::/EFI/BOOT/mmx64.efi
for d in ::/EFI/BOOT/grub.cfg ::/EFI/ubuntu/grub.cfg ::/boot/grub/grub.cfg; do mcopy -i "$ESP" "$WORK/stub.cfg" "$d"; done
cp "$ESP" "$ISO/boot/grub/efi.img"
mcopy -s -i "$ESP" ::/EFI "$ISO/" 2>/dev/null || true

echo "==> xorriso -> $OUT"
rm -f "$OUT"
xorriso -as mkisofs -r -iso-level 3 -full-iso9660-filenames -volid "$LABEL" -o "$OUT" \
  --grub2-mbr /usr/lib/grub/i386-pc/boot_hybrid.img --protective-msdos-label \
  -partition_cyl_align off -partition_offset 16 --mbr-force-bootable \
  -append_partition 2 28732ac11ff8d211ba4b00a0c93ec93b "$ESP" -appended_part_as_gpt \
  -iso_mbr_part_type a2a0d0ebe5b9334487c068b6b72699c7 \
  -c /boot.catalog -b /boot/grub/i386-pc/eltorito.img -no-emul-boot -boot-load-size 4 -boot-info-table --grub2-boot-info \
  -eltorito-alt-boot -e '--interval:appended_partition_2:::' -no-emul-boot \
  "$ISO" 2>&1 | tail -5
( cd "$(dirname "$OUT")" && sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256" )
ls -lh "$OUT"; cat "$OUT.sha256"
echo "==> done. Write with:  sudo ./make-usb.sh $OUT /dev/sdX   (or dd / Rufus in DD mode / balenaEtcher)"
