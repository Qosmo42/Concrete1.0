# Notices

## This project

nbt-wireless is licensed under the PolyForm Noncommercial License 1.0.0 (see [LICENSE](LICENSE),
`SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`), except the files listed under [GPLv3 parts](#gplv3-parts) and the
third-party parts listed below, which keep their own licences.

In plain words: you may use, change and share it for any noncommercial purpose. Selling it, or a product or service that
contains it or installs it, needs written permission. It comes without any warranty (see "No Liability" in the licence).

Required Notice: Copyright (c) 2026 the nbt-wireless contributors

## GPLv3 parts

The Wi-Fi programs `nbtwifi` and `nbtwifi-aa` and the stand-in library built from `src/usb-shim/usbshim.c` are licensed under
the GNU General Public License version 3 ([licenses/GPL-3.0.txt](licenses/GPL-3.0.txt), `SPDX-License-Identifier: GPL-3.0-only`).
The reason: `src/wifi/src/carlink.c` does in C what the host project's GPLv3 `radxa/nbt-bridge.py` (its
`docs/WIRELESS-BRIDGE.md`, Copyright (C) 2026 Valentin Radu) does on a bridge board, and `usbshim` is loaded into the host
project's GPLv3 `nbt_carplay`.

These files of ours are under the GPLv3 (the folders as `./build.sh` compiles them into `nbtwifi` and `nbtwifi-aa`):

- `src/wifi/src/**`, except `src/wifi/src/hci_usb.c` (BSD-3-Clause, see [rtw88](#rtw88))
- `src/wifi/compat/**`
- `src/wifi/qnx/**`
- `src/usb-shim/usbshim.c`
- `tests/wifi/*.c` (they are compiled together with the files above)

These two are compiled into the GPLv3 programs and also into programs under the PolyForm Noncommercial License. They are
available under **either licence, at your choice**:

- `src/wifi/usbdi.h` (also in `aashim`, the stand-in library for Android Auto, from `src/usb-shim/aashim.c`)
- `src/wifi/start.S` (the start code of every program: also `aabt`, `btlink`, `touchpad` and `langas`)

rtw88 (BSD-3-Clause) and lwIP (BSD) inside these programs keep their own licences, see below; both are compatible with the GPL.

Copyright (C) 2026 the nbt-wireless contributors

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as
published by the Free Software Foundation, version 3.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

## The host program, valinet/nbt-aacp

nbt-wireless is an add-on for [valinet/nbt-aacp](https://github.com/valinet/nbt-aacp) and does nothing without it. That
project is **not** included here: you install it yourself, under its own licence (PolyForm Noncommercial 1.0.0; its
`src/carplay/`, `radxa/` and the other parts listed in its `NOTICE.md` are GPLv3). Using the two together is therefore
noncommercial only.

**`src/plugin/` changes a part of it**, its iDrive plugin (`src/idrive/aa_entry_plugin.cpp` at commit `be19f03d`). All of
`src/plugin/` and the plugin built from it are under the PolyForm Noncommercial License 1.0.0
([src/plugin/LICENSE](src/plugin/LICENSE)), from two licensors:

- **The host project's parts** are by its authors: the plugin's source, of which `tools/get_deps.py` downloads the three files
  that the patch needs into `deps/`, the lines of it that `aa_entry_plugin.patch` shows around our changes, and the host
  program's own menu texts in `translations/en.txt`. Its notices:

  Required Notice: Copyright (c) 2026 the NBT Android Auto contributors

  Required Notice: Copyright (c) 2026 nanaisu - NBT-AAD (https://github.com/Sq00ky/Supra-iDrive6-Android-Auto)

- **Our changes and added files** are by the nbt-wireless contributors, 2026-12: the changes in `aa_entry_plugin.patch`,
  `make_package.py`, `build.sh`, `qnx/` (with `start.cpp`), `symbols/`, the translations in `translations/` and `README.md`.

  Required Notice: Copyright (c) 2026 the nbt-wireless contributors

The built plugin, `libNbtAndroidAutoMain.so`, contains both.

While the tests are built, one source file of it (`nbt_native_service.c`) is downloaded into `deps/` and one function,
`find_phone()`, is compiled into a test program on your computer. It is not part of this repository and never goes into the car.

## rtw88

`src/wifi/rtw88/` is the Linux kernel's driver for Realtek 802.11ac chips, from Linux v6.15, "GPL-2.0 OR BSD-3-Clause", used here
under the BSD-3-Clause: [licenses/rtw88-BSD-3-Clause.txt](licenses/rtw88-BSD-3-Clause.txt). Copyright(c) Realtek Corporation;
`sdio.h` also Copyright (C) 2021 Martin Blumenstingl and Jernej Skrabec.

Changed by us, 2026-12: only `fw.c`, function `rtw_fw_write_data_rsvd_page()` (marked `nbtwifi:`). Writing the beacon's page is
tried again up to 5 times, and beacons are held back meanwhile on USB too, unless that is switched off.

`src/wifi/src/hci_usb.c` is BSD-3-Clause as well: written after rtw88's `usb.c`, Copyright(c) 2018-2019 Realtek Corporation
(see its header).

## lwIP

`nbtwifi` and `nbtwifi-aa` contain lwIP 2.2.1 (<https://savannah.nongnu.org/projects/lwip>), BSD licence. All copyright holders
of the lwIP files that are compiled in, and the licence texts: [licenses/lwIP.txt](licenses/lwIP.txt). It is downloaded by
`tools/get_deps.py`.

## Realtek firmware

The adapter needs `rtw8821a_fw.bin`. It is not in this repository: `tools/get_deps.py` downloads it, unmodified and with its
licence (`LICENCE.rtlwifi_firmware.txt`), from [linux-firmware](https://gitlab.com/kernel-firmware/linux-firmware) at its tag `20261124`. The zip of a release
contains both, and the licence text is installed beside it. Do not pass the firmware on without that text.

## The Windows zips

Only `nbt-wireless-<version>-windows.zip` and `…-windows-experimental.zip` contain, in `python/`, a copy of Python and the libraries that `install.py` needs on the computer. They are not in this
repository and never go into the car. `tools/get_deps.py` downloads them from python.org and PyPI with fixed SHA-256 sums; the zip's `SOURCE.txt` lists the addresses. All are
unchanged, except that `python/python314._pth` says where this Python looks for its modules. Each keeps its own licence, and its text is in the zip:

| What | Licence | Text, in `python/` |
|---|---|---|
| Python 3.14.11, "Windows embeddable package", Copyright (c) 2001 Python Software Foundation; with OpenSSL, libffi, bzip2, Zstandard, Expat, zlib-ng, libmpdec, Microsoft's C runtime and others. Only in the experimental zip, from the full package of the same version: the module `tkinter` with Tcl/Tk 9.0.5 and zlib-ng, for the window | PSF License Version 2; the parts keep their own. SQLite, liblzma and LibTomMath, also inside, are in the public domain | `LICENSE.txt`, and for what it leaves out `LICENSE-incorporated.rst` (from Python's documentation) |
| paramiko 3.5.1 | LGPL-2.1 | `Lib/site-packages/paramiko-3.5.1.dist-info/LICENSE` |
| cryptography 51.0.1, with OpenSSL (Apache-2.0) and the Rust libraries listed in its `sboms/` | Apache-2.0 OR BSD-3-Clause | `Lib/site-packages/cryptography-51.0.1.dist-info/licenses/` |
| bcrypt 5.1.0 | Apache-2.0 | `Lib/site-packages/bcrypt-5.1.0.dist-info/licenses/` |
| PyNaCl 1.6.2, with libsodium (ISC) | Apache-2.0 | `Lib/site-packages/pynacl-1.6.2.dist-info/licenses/` |
| cffi 2.1.1 | MIT-0 | `Lib/site-packages/cffi-2.1.1.dist-info/licenses/` |
| pycparser 3.12 | BSD-3-Clause | `Lib/site-packages/pycparser-3.12.dist-info/licenses/` |

**paramiko** is free software under the GNU Lesser General Public License 2.1. Its complete source code is what is in `python/Lib/site-packages/paramiko/` (also at
<https://github.com/paramiko/paramiko>): you may change it there, or put another version in its place, and `install.py` uses that one. Nothing in the licence of this project
forbids that, nor taking the program apart to find faults in such a change.

**nbt-aacp is not in the zip.** If you choose "Fresh" in the experimental window, it downloads its official package 2026.12.14.48 from <https://github.com/valinet/nbt-aacp/releases>, checks its SHA-256 and
runs the installer in it. It is under its own licence, PolyForm Noncommercial 1.0.0.

## Zig

`tools/get_deps.py` downloads the Zig 0.15.2 compiler (MIT, <https://ziglang.org>). Nothing of QNX's development kit is used:
`src/qnx-symbols/` only lists the names of the library functions our programs call, so that they can be linked.

## The connecting animation

The background of the pictures in `src/langas/langas-en.bin` and `src/langas/langas-lt.bin` was generated with Google Gemini, an
AI model; the texts were drawn over it.

## Credits

- [valinet/nbt-aacp](https://github.com/valinet/nbt-aacp): its wireless bridge, `radxa/nbt-bridge.py` and
  `docs/WIRELESS-BRIDGE.md`, is what `src/wifi/src/carlink.c` does inside the head unit.
- xcertplay (<https://github.com/shilapi/xcertplay>, GPL-3.0): the CarPlay protocol knowledge of the host project, and so of the
  CarPlay over Wi-Fi done here, follows it; it was read as the reference. No code of it is included.

## Trademarks

BMW and iDrive are trademarks of BMW AG; Apple, CarPlay, AirPlay, iPhone and Siri of Apple Inc.; Android and Android Auto of
Google LLC; QNX of BlackBerry Limited; Bluetooth of Bluetooth SIG, Inc.; Wi-Fi of the Wi-Fi Alliance; Linux of Linus Torvalds.
Harman, TP-Link and Realtek are names and trademarks of their owners. This project is unofficial and not affiliated with, or
endorsed by, any of them.
