# Changelog

## v2026.12.23

**New: installing from Windows without Python and without typed commands.** The programs that go into the car are the ones of v2026.12.20.3, byte for byte: if that version works in your
car, you do not need this one. The Windows zips were tried on Windows 11 against a make-believe NBT, not yet with a real one.

- **Windows: a zip of its own, `nbt-wireless-<version>-windows.zip`, that needs no Python on the computer.** Unpack it and double-click `nbt-wireless.bat`: a menu opens
  that does what `install.py` does (check, install, start, enable, status, logs, stop, disable, uninstall) and says what comes next. It asks for the NBT's
  password once, shows a `*` for every character, and takes `Ctrl+V`. Inside are Python 3.14.11 and the libraries of `requirements.txt`, unchanged: [NOTICE.md](NOTICE.md).
- **Experimental: `nbt-wireless-<version>-windows-experimental.zip`, the same with a window instead of the menu** (`nbt-wireless-window.bat`). It begins with "Connect": it tries
  SSH, looks at what is installed in the NBT, and offers "Only the patch" or "Fresh". Fresh first downloads nbt-aacp 2026.12.14.48 from its author's GitHub, checks it and installs it
  with its own installer. Not tried with a real NBT yet: [docs/WINDOW.md](docs/WINDOW.md).
- The other zip stays as it was, for macOS, Linux and a Windows computer with Python. The programs for the NBT are the same in all three, and the same as in v2026.12.20.3.

## v2026.12.20.3

First public release. Wireless CarPlay and wireless Android Auto for the original NBT (iDrive 4), as an add-on to
[valinet/nbt-aacp](https://github.com/valinet/nbt-aacp) (tested with 2026.12.14.48, commit be19f03).

- Uses the car's own Bluetooth and a USB Wi-Fi adapter (TP-Link Archer T2U Nano, RTL8821AU, 2357:011e) on 5 GHz; no bridge board or dongle.
- Any phone connected to the car over Bluetooth may connect, the one used last first; switching between iPhone and Android without
  restarting the head unit. Each phone still works over the cable when it is plugged in in place of the adapter.
- Installer for Windows, macOS and Linux: check, install (after a backup), start, stop, enable, disable, status, logs, uninstall (compared
  with the backup).
- A connecting animation for CarPlay on 1280x480 screens (English, or Lithuanian), installed with the rest; a file switches it off.
- Optional: iDrive Touch pad support (`--touchpad`); a changed iDrive plugin with Touchpad and Language pages and translations.
- Release zip with prebuilt programs; build from source with `tools/get_deps.py` and `./build.sh`.
- `install` shows the risks and asks you to type `yes` before it writes anything; `--yes` for scripts. Without a terminal and without `--yes` it refuses.
- 10+ users have confirmed since the release that it works in their cars. In our own car (an F31) the same programs are installed, under the earlier version number
  v2026.12.20.2 (only the version file differs). See "What is proven" in docs/DETAILS.md.
- Licence: PolyForm Noncommercial 1.0.0; the Wi-Fi programs and the USB stand-in for CarPlay are GPLv3; `src/plugin/` is a changed part of
  the host program, under the same PolyForm Noncommercial 1.0.0. Details in [NOTICE.md](NOTICE.md).
