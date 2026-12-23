# ZOE MotionScan for Linux — v0.1

**Iain Williams · Zenith Obsolete Engineering (ZOE)**

An independent, MIT-licensed userspace scanner utility for the Motion F5m
with an Intermec ED30/EA11 scanner. It is not affiliated with or endorsed
by Motion Computing, Zebra Technologies, Intermec or Honeywell.

**Release status: experimental pre-release (Debian build 0.1-2).**
The original manually installed implementation has been tested on one F5m;
the packaged implementation has passed offline tests and awaits on-device
validation. Other tablets, including the C5m, are unverified.

Developed on a Motion F5m running Lubuntu, nicknamed Sandra. Developed and
hardware-tested interactively on 20 December 2026. The original shell-installed
version read EAN-13 and QR codes into FeatherPad using the original physical
button and played the FreeDesktop completion sound.

This packaged revision retains the same hardware command sequence, serial
settings and X11 wedge. Packaging, a hardware identity check, persistent packet
parser and restricted group-based permission setup are new; this exact package
has not yet been installed on the tablet. The packet tests use captured traffic
and do not access hardware.

## Install on a compatible F5m

1. Boot Lubuntu using an X11 desktop session (as on Sandra). Verify the tablet
   has its ED30/EA11 scanner and the MCO0107 controller; see PROTOCOL.md.
2. Copy the .deb to the tablet, open a terminal in that directory and run:

       sudo apt install ./motionscan_0.1-2_all.deb

   APT installs the required Python, X11, sudo, notification and sound utilities.
   Internet access may be required for dependencies on a fresh installation.
3. Authorize your own login only:

       sudo adduser "$(id -un)" motionscan

   Log completely out and back in (or reboot) so group membership takes effect.
4. Verify the raw helper first:

       sudo -k
       sudo -n /usr/sbin/f5m-scan; echo

   Aim the scanner at a barcode or QR code. The helper prints only the decoded
   payload, then powers off the scanner.
5. In LXQt Settings > Shortcut Keys, create a shortcut named MotionScan, command
   **/usr/bin/motionscan**. Press the physical scan key to assign it; on Sandra
   it previously appeared as XF86Launch5 (X11 keycode 192). Enable/save it.
6. Open FeatherPad, place the cursor in the editor, press the scan button and
   scan. Expected behavior: one payload typed, a coin-like completion sound,
   and automatic scanner power-off. Scan both a retail barcode and a QR code.

## Important hardware/security prerequisite

The tested tablet had Secure Boot disabled and Linux lockdown set to none.
Linux lockdown in integrity/confidentiality mode blocks /dev/port even for root.
The package does not disable Secure Boot, change firmware, loosen /dev/port
permissions or install any driver requiring kernel signing.

Check:

    cat /sys/kernel/security/lockdown
    mokutil --sb-state

Keeping Secure Boot enabled is preferable if the system requires its protection.
With the present raw-I/O implementation the scanner helper cannot work under
lockdown; a properly designed kernel driver is a future improvement. Disabling
Secure Boot reduces boot-chain protection and is a separate owner decision.

The helper refuses to run unless the Motion MCO0107 ACPI device and the known
0x68/0x6c I/O mappings are found. Use only on the verified F5m hardware.
Do not assume C5m or older Motion hardware has identical mappings.

## Existing hand-installed v0.1

No need to disturb a working installation. The hand-installed paths were
/usr/local/sbin/f5m-scan and /usr/local/bin/motionscan; its sudo rule was
/etc/sudoers.d/motionscan. This package deliberately uses /usr/sbin/f5m-scan,
/usr/bin/motionscan and /etc/sudoers.d/90-motionscan so it does not overwrite
the original installation. Use the absolute packaged shortcut path when
testing. The old shortcut, if retained, still uses the old implementation;
avoid running both simultaneously. The original helper uses the same lock.

Once the packaged version is proven, the old files can be backed up and
removed manually if wanted. Do not delete them just to install this package.

## Behavior and limits

- One scan per button press; 12-second scan window after startup.
- Valid long packets acknowledged; barcode data length and checksum checked.
- Writes plain printable UTF-8 text; no automatic Enter or automatic URL launch.
- X11 focus identity checked before typing; this is not a complete defense
  against a focus change during typing. Scan into a known text field, not into
  a shell, privileged prompt, or other command interface.
- Nonprintable/binary payloads rejected by wedge; arbitrary Unicode input
  has not been tested.
- Uses the system sound theme, not any proprietary audio.
- Normal timeout/error and termination attempt scanner stop and power-off.
  Forced kill, power loss or hardware faults can bypass cleanup.
- No background service and no scanner configuration or firmware changes.

## Check or troubleshoot

    id -nG
    sudo -l
    ls -ld /sys/bus/acpi/devices/MCO0107:00
    sudo cat /proc/ioports | grep MCO0107
    echo "$XDG_SESSION_TYPE"

Exit codes from the raw helper: 0 = decoded data; 1 = error; 2 = timeout;
3 = concurrent scanner operation. Error details appear on stderr. The desktop
wrapper shows errors or timeouts as notifications.

To revoke a user's access:

    sudo deluser "$(id -un)" motionscan

Log out and back in. To uninstall:

    sudo apt purge motionscan

Remove the LXQt shortcut manually. Uninstall leaves the dedicated system group
in place and does not touch any hand-installed copy.

## Rebuild from source

Extract this source archive and open a terminal in its top-level directory.

    python3 -m unittest discover -s tests -v
    ./build.sh

Requires Python 3, standard POSIX utilities and dpkg-deb (dpkg package).
No proprietary Windows executable, DLL, or firmware is included or required.
The original project code and documentation are released under the MIT licence.
See LICENSE for the terms. Third-party hardware and software names remain
the property of their respective owners. No third-party binaries are distributed.

## Optional plugins

### ZOE StockBook

Barcode-assisted inventory management with online product
identification, offline SQLite storage and CSV export.

Tested on a Motion F5m running Lubuntu.

[StockBook documentation](plugins/stockbook/README.md)
