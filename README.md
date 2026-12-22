# Nemo Transfer Enhanced

![Mint 22.3 Cinnamon](https://img.shields.io/badge/Linux_Mint-22.3_Cinnamon-238636) ![Nemo 6.6.3](https://img.shields.io/badge/Nemo-6.6.3-3465a4) ![Preview](https://img.shields.io/badge/status-prerelease-orange) [![License](https://img.shields.io/badge/license-GPL--2.0--or--later-blue)](LICENSE)

See how fast a file is copying, how much is left and when it might finish. This community patch adds a live GTK and Cairo graph to Nemo’s own **File Operations** window. Keep using Ctrl+C and Ctrl+V. No extra copy engine or background service is required.

**[Download the 0.1.0-rc.1 prerelease](https://github.com/SoumadeepDe/nemo-transfer-enhanced/releases/tag/v0.1.0-rc.1)** · [Restore stock Nemo](#restore-stock-nemo) · [Build from source](#build-from-source)

> **This replaces system packages.** It is an independent preview, unaffiliated with Linux Mint. Save your work and finish file transfers before installing or restoring. Keep a current system backup.

## Compatibility

| Component | Tested target |
|---|---|
| Distribution | Linux Mint **22.3 Zena**, Cinnamon edition |
| Desktop session | X11 |
| Processor | 64-bit Intel or AMD (amd64 / x86_64) |
| Original Mint package | `6.6.3+zena` |
| Enhanced package | `6.6.3+zena+transfergraph3` |

Other Mint releases, LMDE, Wayland, ARM and other Nemo versions are unverified. The installer refuses unsupported systems and machines with `libnemo-extension-dev`. Do not force a downgrade to use this preview.

## Install on Linux Mint

1. Download **nemo-transfer-enhanced-0.1.0-rc.1-mint22.3-amd64.tar.gz** and **SHA256SUMS** from the [prerelease assets](https://github.com/SoumadeepDe/nemo-transfer-enhanced/releases/tag/v0.1.0-rc.1). Save both in Downloads. GitHub’s automatic source ZIP is for developers.
2. Open Terminal with **Ctrl+Alt+T**. Check the download before extracting it.

```bash
cd "$(xdg-user-dir DOWNLOAD)"
grep '  nemo-transfer-enhanced-0.1.0-rc.1-mint22.3-amd64.tar.gz$' SHA256SUMS | sha256sum -c -
```

3. Continue only if the check prints **OK**. Checksums detect corruption. Download both files from the trusted project release. Inspect the local Python scripts before running them.

```bash
tar -xzf nemo-transfer-enhanced-0.1.0-rc.1-mint22.3-amd64.tar.gz
cd nemo-transfer-enhanced-0.1.0-rc.1-mint22.3-amd64
python3 install.py --check
python3 install.py
```

4. The first command using Python checks the system and simulates APT. The second saves and verifies your original Mint packages and recovery script in **~/nemo-recovery/** before offering installation. Internet access to Mint’s package repository is needed for the first backup. If the originals are unavailable, stop.
5. Expect only **nemo**, **nemo-data**, **libnemo-extension1** and, if already installed, **nemo-dbg**. No removals. Type `INSTALL` and enter your password locally when sudo asks. Run the Python scripts as your normal user.
6. **Log out and back in** so Cinnamon starts the new executable. Copy a large file between folders. Quick operations can finish before Nemo shows its progress window, usually after about two seconds.

The archive contains the individual .deb files. Use the installer so APT checks dependencies and installs the matching set. It leaves the default folder handler alone. Do not mix versions or install the debug package separately.

## Restore stock Nemo

Finish every transfer. Run this command from any directory, even if you deleted the download.

```bash
python3 ~/nemo-recovery/restore-nemo.py
```

Review the plan, type **RESTORE** and authenticate. Log out and back in. Verify with `dpkg-query -W nemo`. Expect `6.6.3+zena`. The helper checks original package hashes and refuses unexpected versions or removals. A newer official update may supersede this build. Keep official updates enabled.

If Cinnamon is unavailable, press **Ctrl+Alt+F3**, log in and use the same command. A separate copy of [restore-nemo.py](scripts/restore-nemo.py) is in the download and release assets. Keep the verified backups until recovery is complete. To remove the saved window dimensions, delete only `~/.config/nemo/transfer-window.ini` if present. Keep your other Nemo settings.

## Using the dialog

| Stock Nemo | Enhanced view |
|---|---|
| Standard progress and rate text | Large percentage, progress bar and one estimated time remaining |
| Current operation details | Expand **Details** for current, average and peak speed, elapsed time, bytes, item counts, file and folder names |
| Native controls and file engine | Same engine and controls with a separate graph per active transfer |

Resize the window to enlarge the graph. Normal dimensions are remembered. The graph follows the GTK theme and scales automatically over up to 60 seconds. No settings panel is needed. A move on the same filesystem can be an instant rename with no bytes to chart.

## Build from source

Use a clean checkout on the target Mint system. These developer commands install build dependencies and compile packages. Review any APT changes before accepting.

```bash
sudo apt install git build-essential fakeroot dbus-x11 xvfb xauth docbook-xsl
git clone --branch v0.1.0-rc.1 https://github.com/SoumadeepDe/nemo-transfer-enhanced.git
cd nemo-transfer-enhanced
scripts/source.sh
sudo apt build-dep ./build/nemo
scripts/build.sh --prepared
python3 tests/test_packages.py
python3 scripts/install.py --local-build --check
python3 scripts/install.py --local-build
```

Only use `--local-build` with packages you built yourself. It trusts your local package contents. To upgrade from this preview, restore stock first and check the next release’s version requirements.

## Evidence and limitations

Real 16 GiB local copies were verified with Mint-Y and Mint-Y-Dark. Native clipboard copy and Replace were exercised during development. Package installation and isolated downgrade were checked. A full desktop regression suite, USB, network/GVfs, simultaneous real transfers and a controlled comparison with stock remain outstanding. [Testing and maintenance](docs/maintenance.md) covers performance and reproducibility.

The project carries [one reviewable patch](packaging/nemo.patch) against [Linux Mint Nemo 6.6.3](https://github.com/linuxmint/nemo/tree/1f0689771f6836bd774f0120a602a06e52c718eb). See [authors](AUTHORS.md), [GPL-2.0-or-later](LICENSE), [contributing](CONTRIBUTING.md) and [security](SECURITY.md). Report issues with the template and remove private paths from logs.
