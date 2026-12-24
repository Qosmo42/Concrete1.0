# Scrub: Secure Erase Platform v1.0.0

First release. Bootable USB tool that securely erases SSD/NVMe drives and writes a PDF + JSON report per drive.

**Highlights**
- NVMe Sanitize / Format NVM and ATA Security Erase, with overwrite fallback labelled as Clear level
- Standards: NIST 800-88 Purge/Clear, PCI DSS (via NIST Purge), IEEE 2883-2022 Purge, DoD 5220.22-M 3-pass (legacy); reports state whether the standard was met
- One-page settings screen; configuration saved to the USB stick and offered at boot
- Scrollable on-screen report; PDF + JSON with S.M.A.R.T. data, make/model/serial, date, commands, verification
- BIOS + UEFI + Secure Boot (Canonical-signed boot chain)

**Assets**
- `scrub.iso` (about 375 MB) and `scrub.iso.sha256`

**Status:** tested in virtual machines only; ATA Security Erase, NVMe Sanitize and all physical hardware are untested. Read the README, and test on a spare drive first.

Write to USB: `sudo ./make-usb.sh scrub.iso /dev/sdX` (Linux) or Rufus in DD mode / balenaEtcher.
