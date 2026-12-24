[← Back to the README](../../README.md)

# plugin: the changed iDrive plugin (optional)

The host program's iDrive plugin (`libNbtAndroidAutoMain.so`, from nbt-aacp's `src/idrive/aa_entry_plugin.cpp`) with our changes,
and a tool that puts it into a copy of nbt-aacp's official installer. **Optional:** the wireless part of nbt-wireless works
without it. **Noncommercial only:** this folder is under the PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)), like the host
program and most of nbt-wireless. The host program's parts are by its authors, our changes and added files by the nbt-wireless
contributors ([Licence](#licence)).

It is made for nbt-aacp **v2026.12.14.48-be19f03d** and only for it.

## What it changes

Against nbt-aacp commit `be19f03d` ([aa_entry_plugin.patch](aa_entry_plugin.patch)):

- **CarPlay > Settings > Touchpad:** the settings of [touchpad/](../touchpad/README.md) (on / off, sensitivity, how to push, sideways). They
  only matter when the touch pad program was installed with `--touchpad`.
- **CarPlay > Settings > Language:** "Automatic" (default: iDrive's own language) or Lithuanian, which iDrive does not offer. The menu
  is translated into iDrive's 25 languages plus Lithuanian (the official one has German, and English for the rest; its
  checkboxes are English in every language). A pick applies after a reboot.
- **Parking assistant and reverse gear:** the phone's picture stays away while iDrive's parking window is up, and always in reverse.
  After the driver's own iDrive key CarPlay / Android Auto can be opened again. When iDrive ends the parking assistant, CarPlay comes
  back if it was the screen before, unless the driver chose an iDrive screen meanwhile. A second reverse gear, after the driver
  had left the parking window, gets iDrive's window again (iDrive itself takes it for a repetition and opens nothing). That call is
  made on iDrive's HMI thread; anything unexpected in `HmiMain3D` and it stays off.
- **The first screen after a start:** when CarPlay / Android Auto was the last screen the driver had, its page is opened once, as a
  long BACK does, unless an iDrive key was pressed first.
- **Calls:** a file that says only whether a call is going on (never the number), written atomically, so that the wireless
  controller never drops a phone during a call.
- **The connecting animation** ([langas/](../langas/README.md), installed with nbt-wireless) can ask for the texts of the connecting page
  to be left out while it is shown; it also follows the language setting (Lithuanian, or English for anything else).
- The "About" page: the host program's own lines, only translated, and right after its address ours:
  `https://github.com/aurimelisprojects/nbt-wireless`. That row can be selected (pressing it does nothing), so that the knob scrolls
  down to the button "Reboot and use slot B" below it.
  The version of the slot in use ends in `+nbt-wireless`.

## What is proven

- **In the car** (one F31, since 2026-12-14, in daily use): the parking assistant and reverse gear, the first screen, calls; the
  Touchpad page since 2026-12-19 (the sensitivity settings work).
- The car has the plugin with the Touchpad and Language pages. Built from this patch, the plugin is byte for byte our own build with
  the Language page, except one log line; that build also ran in an NBT emulator at home without faults. The translations other than
  English and Lithuanian are ours, not by native speakers: corrections are welcome.

## Use

You need nbt-aacp's official installer, `NBT-AndroidAuto-Installer-2026.12.14.48-be19f03d-python.zip`, from its release
[v2026.12.14.48-be19f03d](https://github.com/valinet/nbt-aacp/releases/tag/v2026.12.14.48-be19f03d) (it is checked against a fixed
SHA-256). In the unpacked nbt-wireless zip (the plugin is already built there):

```sh
python3 src/plugin/make_package.py ~/Downloads/NBT-AndroidAuto-Installer-2026.12.14.48-be19f03d-python.zip
python3 ~/Downloads/NBT-AndroidAuto-Installer-2026.12.14.48-be19f03d-python-nbt-wireless/nbt_aa_installer.py
```

The second line is nbt-aacp's own installer, from the new folder: install, then reboot, as its README says. It installs into the
slot that is not in use, so the version you had stays in the other one; iDrive's "About" page switches back to it. Then run
nbt-wireless's `install.py install` again (it marks its version in the slot in use).

Its version is `2026.12.14.48-be19f03d+nbt-wireless`. Against the official installer only these change: the plugin,
`NbtAndroidAuto.xml` (the two pages, a text number for each setting), `NbtAndroidAuto_ALL_Texts.zip`, two new archives
`texts-auto.zip` and `texts-lt.zip` (the languages), and `manifest.json`. `make_package.py` stops if anything else would differ.

## Build

`python3 tools/get_deps.py` downloads the three source files of nbt-aacp at commit `be19f03d` (fixed SHA-256), then
`sh src/plugin/build.sh` (also part of `./build.sh`) applies the patch and builds `build/plugin/libNbtAndroidAutoMain.so` with Zig.
No file of a car or of QNX is needed: `qnx/` holds the few C declarations it uses, written from the official build's machine
code, and `symbols/` the names of the NBT's libraries that it calls, so that it can be linked.

Translations: `translations/<language>.txt` (`en.txt` is the source and explains the format);
`python3 src/plugin/make_package.py --check-translations`.

## Licence

PolyForm Noncommercial License 1.0.0, [LICENSE](LICENSE): everything in this folder and the built plugin, from two licensors.

nbt-aacp's parts (the plugin's source that the patch changes, the lines of it shown in the patch, its own menu texts in
`translations/en.txt`) are by its authors. Its notices:

Required Notice: Copyright (c) 2026 the NBT Android Auto contributors

Required Notice: Copyright (c) 2026 nanaisu - NBT-AAD (https://github.com/Sq00ky/Supra-iDrive6-Android-Auto)

Our changes and added files (the changes in `aa_entry_plugin.patch`, `make_package.py`, `build.sh`, `qnx/` with `start.cpp`,
`symbols/`, the translations and this README) are by the nbt-wireless contributors:

Required Notice: Copyright (c) 2026 the nbt-wireless contributors

The built plugin contains both. More in [NOTICE.md](../../NOTICE.md).
