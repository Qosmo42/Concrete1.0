# Install on Linux

Linux on x86-64 is Deciplain's release-candidate platform, with the full feature set, including coding agents in a
bubblewrap sandbox. Deciplain installs for your user only. Administrator rights are needed only for the few system
packages below. Installing, updating, rolling back and uninstalling never touch your data.

## 1. System packages

You need:

- Python 3.11 or newer, with its `venv` module;
- the D-Bus bindings for the keyring;
- bubblewrap for the sandbox;
- git (coding agents check a project's git state).

On a desktop these are usually one command:

| Distribution | Command |
|---|---|
| Debian 12, 13 / Ubuntu 24.04 and derivatives | `sudo apt install python3 python3-venv python3-dbus bubblewrap git` |
| Fedora 42 | `sudo dnf install python3 python3-dbus bubblewrap git` |
| Arch Linux | `sudo pacman -S python python-dbus bubblewrap git` (not tested yet) |

A desktop session normally already has a keyring (KDE Wallet, GNOME Keyring, or KeePassXC with Secret Service) and a
browser. Deciplain opens its window in a Chromium-family browser (Chrome, Chromium, Brave, Edge, Vivaldi) as an app
window, or in Firefox with its own clean profile.

Optional, for the coding agents: install Codex, Claude Code or Antigravity and sign in with your own account.
`deciplain doctor` links to each official install page. Deciplain never installs them for you.

## 2. Install

Download `deciplain-<version>.tar.gz` and `SHA256SUMS.txt` from the [Download](../download.md) page, then run:

```sh
sha256sum -c --ignore-missing SHA256SUMS.txt
tar -xzf deciplain-<version>.tar.gz
cd deciplain-<version>
./install.sh
```

The installer:

- checks your system;
- creates a private Python environment and installs the Python packages (this needs an internet connection to the
  Python Package Index);
- adds **Deciplain** to your applications menu and installs the `deciplain` command in `~/.local/bin`.

It finishes by running `deciplain doctor`, which lists anything still missing and how to fix it.

Open Deciplain from the applications menu, or run `deciplain`. Continue with
[First start](../getting-started/first-start.md).

The installer writes only these paths:

| Path | Contents |
|---|---|
| `~/.local/share/deciplain/versions/<version>/` | The application and its Python environment |
| `~/.local/share/deciplain/current`, `previous` | The version in use, and the one before it |
| `~/.local/bin/deciplain` | The command |
| `~/.local/share/applications/luna-sol-orchestrator.desktop`, `~/.local/share/icons/hicolor/*/apps/deciplain.*` | Menu entry and icons |

## Where Deciplain keeps things

| What | Where |
|---|---|
| Projects, settings, history, browser profile, logs | `$XDG_STATE_HOME/deciplain` (normally `~/.local/state/deciplain`), mode 0700 |
| Provider keys and the device secret | The Secret Service keyring: KDE Wallet, GNOME Keyring or KeePassXC (entries named `Luna/Sol Provider Credential` and `Luna/Sol Trusted Device`) |

## From a source checkout

A source checkout has no built interface. `./install.sh` builds it when Node.js 18 or newer (`npm`) is installed;
otherwise use a release archive. To run from a checkout without installing, see
[Contributing](../project/contributing.md).

## What has been verified

On fresh Debian 13, Debian 12, Ubuntu 24.04 and Fedora 42 systems (x86-64, as an ordinary user with a session
keyring, from the release archive), and on a Debian 13 KDE Plasma desktop. The details are in
[Platform support](../reference/platform-support.md).
