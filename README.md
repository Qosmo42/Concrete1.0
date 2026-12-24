# Scrub: Secure Erase Platform

**Scrub** is a bootable USB platform that securely erases SSDs and NVMe drives for secure disposal, then produces a **PDF report and a machine-readable JSON record for every drive**: make, model, serial, firmware, capacity, S.M.A.R.T. data before and after, date and time, the exact commands run, verification results, and whether the erase met the standard you asked for.

It boots on legacy BIOS and UEFI machines (including UEFI Secure Boot), runs entirely from the stick, and needs no network.

> **Status: v1.0.0 - tested in virtual machines only.** Nothing has been run against a physical SSD yet. See [Testing status](#testing-status) and run every method once on a spare drive before relying on it for real disposals.

---

## Contents
- [Features](#features)
- [Quick start](#quick-start)
- [Using the tool](#using-the-tool)
- [Settings page and saved configuration](#settings-page-and-saved-configuration)
- [Erase standards](#erase-standards)
- [Erase methods](#erase-methods)
- [Verification](#verification)
- [Reports](#reports)
- [Command-line mode](#command-line-mode)
- [Building the ISO](#building-the-iso)
- [Repository layout](#repository-layout)
- [Testing status](#testing-status)
- [Limitations and warnings](#limitations-and-warnings)
- [Troubleshooting](#troubleshooting)
- [Licenses and source availability](#licenses-and-source-availability)

## Features
- Hardware erase where the drive supports it: **NVMe Sanitize** (block / crypto erase), **NVMe Format NVM** secure erase, **ATA Security Erase** (enhanced when available).
- Fallback **full-device overwrite** with a complete read-back check, always labelled as *Clear* level, never as a hardware purge.
- Choice of erase standard: NIST SP 800-88 Purge / Clear, PCI DSS (via NIST Purge), IEEE 2883-2022 Purge, DoD 5220.22-M 3-pass (legacy).
- Every report states the standard requested and whether it was **met**.
- Several drives erased **in parallel**, one report each.
- One-page **settings screen** (arrow keys + Enter), with the configuration **saved to the USB stick** and offered again at the next boot.
- Full report shown on screen in a **scrollable viewer** after the erase, and saved as PDF + JSON.
- Protection against erasing the wrong disk: the boot media and anything mounted are blocked; a red list of every drive to be destroyed and a typed `ERASE` confirmation are required.
- Handles drives frozen by the BIOS (offers a suspend/resume cycle).

## Quick start
1. Download `scrub.iso` (and `scrub.iso.sha256`) from the **Releases** page and verify it:
   ```bash
   sha256sum -c scrub.iso.sha256
   ```
2. Write it to a USB stick (4 GB or larger; **everything on the stick is erased**).
   - **Linux** (also creates a `WIPEREPORTS` partition for your reports and saved settings):
     ```bash
     sudo ./make-usb.sh scrub.iso /dev/sdX      # needs: gdisk exfatprogs
     ```
   - **Any OS**: [Rufus](https://rufus.ie) in **DD Image mode**, or [balenaEtcher](https://etcher.balena.io). Then use a *second* stick formatted FAT32/exFAT/ext4 for reports (the tool lists it as a destination).
3. Boot the computer whose drives you want to erase from the stick (UEFI or legacy; Secure Boot may stay on). Choose **Scrub - start tool** in the boot menu (it starts by itself after 5 seconds).
4. Follow the on-screen steps below.

## Using the tool
1. **Start-up.** The tool mounts a partition labelled `WIPEREPORTS` automatically. If a saved configuration is found it asks *Load this configuration?*; otherwise it offers to open the settings page. You then confirm the **date and time** (the live system has no network time; the report date comes from this clock).
2. **Main menu**

   | Key | Action |
   |---|---|
   | 1 | Erase drives |
   | 2 | Settings page |
   | 3 | Choose report destination (USB stick / disk) |
   | 4 | Show detected drives (read-only) |
   | 5 | Set date/time |
   | 6 | Keyboard layout (US, Swedish, German, French, UK, Norwegian, Danish, Finnish, Spanish, Italian) |
   | 7 | Safely unmount the report destination (do this before pulling the stick) |
   | s / r / p | Shell / reboot / power off |

3. **Erase drives (1).** Pick drives by number (`1,3` or `all`). Boot media and mounted drives cannot be selected. The tool reads each drive (read-only), shows the **plan** per drive (methods in order, and whether the chosen standard can be met), optionally asks for an asset tag, lists every drive that will be destroyed in red, and requires you to type `ERASE`.
4. **Progress.** All selected drives run in parallel with a live status table. Do not power off or unplug anything while it runs.
5. **Results.** A summary appears, then Enter opens each report in the scrollable viewer (see below). The PDF and JSON are copied to the report destination and verified by hash.
6. **Finish.** Menu item **7** unmounts the stick safely.

**Report viewer keys:** Up/Down = line, PgUp/PgDn (or Space / `b`) = page, Home/End = top/bottom, Enter = next page (exits at the end), `q` or Esc = done.

A root shell is available on the second console (Alt+F2) and via menu item `s`.

## Settings page and saved configuration
Menu item **2** shows every option on one page. **Up/Down** selects a field, **Enter** changes it (a popup list for choices, inline editing for text), **Esc** goes back.

| Field | Meaning |
|---|---|
| Operator name, Reference | Printed on every report |
| Timezone | IANA name (e.g. `Europe/Stockholm`); used for report dates |
| Erase standard | See [Erase standards](#erase-standards) |
| Hardware erase order | *Auto* (NVMe block erase first) or *crypto erase first* (faster) |
| If hardware erase is unavailable | *Overwrite* (Clear level, report says the standard was not met) or *Skip the drive* (left untouched) |
| Verification sample size | Standard (~5,600 blocks) or Extended (~66,000 blocks) |
| Ask for asset tag per drive | Yes / No |
| Show full report on screen | Yes / No |
| After the erase finishes | Return to menu / Power off (15 s countdown, Ctrl-C cancels) |
| Report destination | Choose the stick/disk for reports and the saved settings |
| Load / Save configuration | Read / write the settings on the stick |

The configuration is stored as `scrub-config.json` in the root of the report stick. It is saved when you use *Save* and automatically when an erase starts, and is offered at the next boot. Because the ISO itself is read-only, **a report stick (ideally the `WIPEREPORTS` partition made by `make-usb.sh`) is required for settings to persist.**

## Erase standards
| Setting | What is done | Counts as met when |
|---|---|---|
| **NIST SP 800-88 Rev.1 Purge** (default) | Firmware-level erase (see below) | a hardware erase completed and verified |
| **PCI DSS** (via NIST Purge) | Same as Purge. PCI DSS requires cardholder data on media to be rendered unrecoverable but names no wipe method; Purge is the accepted way to meet it. Overwrite-only results do **not** satisfy it | a hardware erase completed and verified |
| **IEEE 2883-2022 Purge** | Same commands as NIST Purge | a hardware erase completed and verified |
| **NIST SP 800-88 Rev.1 Clear** | One overwrite pass (zeros) with full read-back | the overwrite verified |
| **DoD 5220.22-M 3-pass** (legacy) | Zeros, ones, random; read-back of the last pass | the overwrite verified. Designed for magnetic disks; flagged as not recommended for SSDs |

If a Purge-based standard is requested and the drive offers no usable hardware erase, the *fallback* setting decides: overwrite (the report then says **standard NOT met**, amber banner) or skip the drive.

PCI DSS requirement numbers cited in the tool (9.4.7 in v4.0, 9.8.2 in v3.2.1) are from memory of those documents; check them against the current standard before quoting them in a compliance document.

## Erase methods
In *Purge* standards the first method that completes **and** verifies wins:

| Drive | Methods, in order |
|---|---|
| NVMe | Sanitize block erase → Sanitize crypto erase → Format NVM SES=2 (crypto) → Format NVM SES=1 (user data erase). Sanitize is skipped on controllers with several namespaces (it is controller-wide); Format NVM is used instead |
| SATA | ATA Security Erase (enhanced if supported). The temporary ATA password is removed again if the erase fails, so the drive is never left locked |
| Anything else (USB bridges, SAS, ...) | No hardware command is issued; only overwrite is possible |

A frozen SATA drive (common: the BIOS freezes the security state at boot) is detected; the tool offers a suspend-to-RAM cycle (about 10 s) to unfreeze it, or you can hot-replug the SATA data cable.

## Verification
- **Hardware erases:** before the erase the tool hashes the first 4 MiB, the last 4 MiB and 4,096 random 4 KiB blocks (65,536 with *Extended*). After the erase it re-reads them with `O_DIRECT` (never from page cache). **No block that held data may be unchanged**, and a `wipefs` scan must find no partition table or filesystem signatures. If every sampled block was already blank the result is marked *limited verification*.
- **Overwrites:** every byte is read back and must equal the final pass (random passes are regenerated from a seed).
- The command's own success status is necessary but not sufficient: a method that "succeeds" without changing the data is rejected and the next method is tried.

## Reports
Each drive produces, in `scrub-reports/` on the report destination:
- `SCRUB_<date>_<model>_<serial>_<status>.pdf`
- the same name with `.json`: the full machine-readable record, with a **SHA-256 of the record** that is also printed in the PDF.

The PDF contains: status banner and standard (met / not met); make (inferred from the model string / NVMe vendor ID, and labelled as inferred), model, serial, firmware, WWN, capacity, sector sizes; date and time in local time and UTC, whether the operator confirmed the clock, operator, reference, asset tag, erase host; the plan, each attempted method with its result; verification figures; S.M.A.R.T. summary before and after, the full attribute table (or NVMe health log) from before the erase; the event timeline and command audit log; signature lines; and appendices with the raw `smartctl` output. If no destination is selected, reports exist only in RAM and are lost at power-off (the tool warns you).

## Command-line mode
For scripting (run as root on the live system; the same safety checks apply):

```bash
scrub --list
scrub --erase /dev/nvme0n1 --erase /dev/sda --yes-destroy-data \
         --standard nist-purge --operator "A. Svensson" --reference "Batch 7" \
         --tz Europe/Stockholm --clock-confirmed [--report-dir DIR]
```
Options: `--standard nist-purge|pci-dss|ieee-2883|nist-clear|dod-3pass`, `--fallback overwrite|skip`, `--hw-order auto|crypto-first`, `--sample standard|extended`. Without `--report-dir` a `WIPEREPORTS` partition is mounted automatically, otherwise reports stay in RAM. Exit status: `0` all drives met the standard, `2` at least one did not, `3` refused / nothing to do.

## Building the ISO
Requires an Ubuntu 22.04+/Debian 12+ x86_64 host with internet access and root:

```bash
sudo ./build-iso.sh          # about 10 minutes; resumable if interrupted
# -> scrub.iso and scrub.iso.sha256 (about 375 MB)
```
It debootstraps Ubuntu 24.04 (`noble`), installs the kernel, casper, `smartmontools`, `hdparm`, `nvme-cli`, Python and ReportLab, adds the tool and its auto-start service from `overlay/`, prunes firmware that storage and USB drivers do not need (display-driver firmware is kept), builds a squashfs, and assembles a hybrid ISO that boots in BIOS and UEFI using Canonical's signed shim/GRUB/kernel for Secure Boot. Builds are not bit-for-bit reproducible, so the checksum differs between builds.

GRUB menu entries: *start tool*, *safe graphics (nomodeset)*, and a *serial-console debug* entry. Kernel parameters disable systemd's GPT auto-mounting so no swap or other partition on a target drive is ever activated.

## Repository layout
```
overlay/usr/local/bin/scrub            the tool (single Python 3 file)
overlay/usr/local/bin/scrub-launcher   restarts the tool on tty1; Enter-to-shell handling
overlay/etc/systemd/system/               auto-start service, tty2/serial root autologin
overlay/etc/initramfs-tools/conf.d/       initramfs settings
build-iso.sh                              builds the ISO (resumable stages)
make-usb.sh                               writes the ISO to a stick + WIPEREPORTS partition (Linux)
tests/                                    unit tests: parsers, plans, overwrite engine, PDF, pager
RELEASE_NOTES.md                          release notes
publish.sh / publish.ps1                  publish this repo + release with the GitHub CLI (bash / PowerShell)
```
Run the tests with `cd tests && for t in test_*.py; do python3 $t; done` (needs `python3-reportlab`; the pager test also needs `pexpect` and `pyte`; the overwrite test needs a filesystem that supports `O_DIRECT`, i.e. not tmpfs).

## Testing status
**Tested** (in QEMU, BIOS/GRUB and UEFI Secure Boot with Microsoft keys):
- the ISO builds, boots and starts the tool; drives are detected with correct serials;
- NVMe **Format NVM (SES=1)** with verification (virtual NVMe);
- overwrite fallback, **1-pass and 3-pass**, with full read-back, including a tamper test (one altered byte is detected);
- the settings page, saving to and reloading from the stick, all three of PCI DSS (met on NVMe; skipped; "not met" with overwrite fallback), DoD 3-pass;
- both disk images checked from outside the VM to be completely wiped; reports and JSON hashes validated; wrong confirmations abort safely;
- the PDF layout (success / Clear / failed variants), the on-screen report and the scrolling viewer.

**Not tested - treat as unproven:**
- **any real hardware**;
- **ATA Security Erase** (QEMU cannot emulate it; only the `hdparm -I` parser is tested, against sample output as remembered), and the frozen-drive suspend/resume path;
- **NVMe Sanitize** (not supported by QEMU) and the exact JSON field names of `nvme sanitize-log` on real drives;
- S.M.A.R.T. output from real drives (the report layout was tested with synthetic data and with QEMU's virtual drives);
- the "power off after erase" option, the keyboard-layout names, and `make-usb.sh`.

## Limitations and warnings
- **This tool irreversibly destroys data.** Check the drive list and serial numbers every time.
- Verification is based on what the host can read. It **cannot prove** that data is gone from flash the drive does not expose (remapped or over-provisioned blocks). An overwrite on an SSD is *Clear* only. For highly sensitive data use a hardware Purge, or destroy the drive physically.
- Hardware erase depends on the drive's firmware doing what it claims; the sampled verification catches gross failures but not subtle ones.
- Drives behind USB bridges, some RAID/HBA controllers and some NVMe-over-fabric devices do not pass the erase commands through; the tool then falls back to overwrite (or skips, per your setting).
- The report date comes from the machine's clock. Confirm it when asked; the report records whether you did.
- The report is a record of what software did; it is not a legal certification.

## Troubleshooting
| Symptom | Likely cause / fix |
|---|---|
| Drive shows "frozen" | Accept the suspend/resume offer; or hot-replug the SATA data cable; or boot with the drive attached as a secondary drive and retry |
| Plan only offers overwrite for a SATA SSD | The drive does not report the ATA Security feature set, is in a USB enclosure, or already has a password set (hardware erase then unavailable) |
| "IN USE (mounted)" / "BOOT MEDIA" | Protected on purpose; unmount it (menu 7 for the report stick) or choose another drive |
| No saved settings after reboot | No report stick was selected when saving; use a stick with a `WIPEREPORTS` partition (`make-usb.sh`) or choose the destination in Settings first |
| Black screen at boot | Pick *safe graphics (nomodeset)* in the boot menu |
| Won't boot with Secure Boot | The shim/GRUB/kernel are Canonical-signed and worked in testing; if firmware has custom keys, disable Secure Boot or enrol Canonical's key |

## Licenses and source availability
The tool and scripts in this repository have **no license chosen yet**; add one (for example MIT or Apache-2.0) before encouraging reuse. The ISO bundles Ubuntu 24.04 packages (Linux kernel, `hdparm`, `smartmontools`, `nvme-cli`, GRUB, util-linux, ...) under their own licenses, including the GPL. Their source is available from Ubuntu's archive (`apt-get source <package>` on Ubuntu 24.04); the ISO is built by `build-iso.sh` from that archive. ReportLab is BSD-licensed.
