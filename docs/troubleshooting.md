# Troubleshooting

Start with the diagnostics:

| System | How |
|---|---|
| Windows | Start menu → **Deciplain diagnostics** |
| macOS | In Terminal: `/Applications/Deciplain.app/Contents/MacOS/Deciplain doctor` |
| Linux | `deciplain doctor` |

The diagnostics check:

- Python and its packages;
- the interface build and the state folder;
- the keyring and the sandbox;
- the desktop pieces and the coding agents;
- your role configuration.

They say how to fix what is missing. They never read a key and never call a model, so their output is safe to share
in an issue.

## Windows

**"Windows protected your PC" (SmartScreen)**: the installer is not code-signed yet. Choose **More info**, check the
file name, then **Run anyway**. Download only from the official GitHub Releases page, and
[compare the checksum](download.md#check-the-download).

**Deciplain opens in a browser instead of its own window**: the Microsoft Edge WebView2 Runtime is missing or could
not start. Run **Deciplain diagnostics** to see which. The runtime is a free download from Microsoft ("Evergreen
Bootstrapper"); install it and open Deciplain again.

**Nothing opens after starting Deciplain**: run **Deciplain diagnostics** to see what is missing. The logs are in
`%LOCALAPPDATA%\Deciplain\state`: `server.log` for the local server, `window.log` for the window.

**The installer says Deciplain is still running**: let it close Deciplain, or close it yourself first. Background
project work stops with it, and you can start it again later from **Project Controls**.

**Coding agents are shown as unavailable**: this is expected on Windows: Codex and
Claude Code cannot work inside Deciplain's Windows sandbox, and the message says why. For the same reason, **Connect
and sign in** is refused on Windows. See [Sandboxes](reference/sandboxes.md#why-windows-refuses-coding-agents).

## macOS

**"Deciplain cannot be opened" or "cannot verify the developer"**: the app is not signed with an Apple Developer ID
yet. Open **System Settings → Privacy & Security**, choose **Open Anyway** next to the message about Deciplain, and
confirm. This is needed only once.

**The window opens in the wrong browser, or not at all**: Safari cannot be used for the app window. Install Google
Chrome, Microsoft Edge, Brave, Chromium, Vivaldi or Firefox.

**Coding agents are shown as unavailable**: this is expected on macOS in 0.1.0-rc.2 and earlier. Since
0.1.0-rc.3 they are experimental, and they are shown as unavailable when the sandbox's isolation probe fails; the message names what the
probe could reach. See [Platform support](reference/platform-support.md).

**Claude Code: "This computer's sign-in" shows "Cannot be confirmed"**: the sign-in you made in Claude
Code itself is kept in your Keychain, which Deciplain does not read and its sandbox cannot reach. Choose **Connect
and sign in** for Claude Code in Deciplain instead: that sign-in runs inside the sandbox and is kept in the account's
private folder. See [Sandboxes](reference/sandboxes.md#signing-in-to-claude-code-on-macos).

## Installing on Linux

**"Python's venv module is missing"**: Debian and Ubuntu split it into its own package:
`sudo apt install python3-venv`, then run `./install.sh` again.

**"Python 3.11 or newer is needed"**: your distribution's Python is too old. Use a newer distribution release, or
point the installer at a newer Python: `PYTHON=/usr/bin/python3.12 ./install.sh`.

**Installing the Python packages fails**: the installer needs to reach the Python Package Index. Check your internet
connection or proxy (`HTTPS_PROXY`), then run it again. A failed install changes nothing.

**`deciplain: command not found`**: `~/.local/bin` is not on your `PATH` yet. Log out and in again (most
distributions add it automatically once it exists), or add `export PATH="$HOME/.local/bin:$PATH"` to your shell
profile. The applications-menu entry works either way.

## Starting

**"No supported browser was found"**: install a Chromium-based browser (Chrome, Chromium, Brave, Edge, Vivaldi) or
Firefox. Without a browser you can still start the server with `deciplain --no-browser`, open
`http://127.0.0.1:8000` in any browser, and sign in with a one-time code from `deciplain cli session issue-unlock`.

**"Another local program is already using its loopback port (127.0.0.1:8000)"**: close that program, or start
Deciplain on another port: `deciplain --port 8010`.

**"The local Deciplain background service failed to become ready in time"**: look at `server.log` in the state
folder (`deciplain doctor` shows where it is).

**The window asks for an unlock code**: the session ended. Sessions end after one hour without activity and after
eight hours at most. Open Deciplain from the applications menu (or run `deciplain`) to sign in again through your
trusted device; nothing else is lost.

**The keyring is locked or missing ("KEYRING_UNAVAILABLE")**: unlock your wallet or keyring (KDE Wallet, GNOME
Keyring, KeePassXC) and try again. Without a Secret Service keyring you can give a provider key through an
environment variable you name in **Settings → AI providers**.

## Providers and models

**"No model is connected yet"**: open **Settings → AI providers**, or **Set up models** in the chat, and give the
Guide and the Architect a model. Nothing is sent until then.

**"Nothing answered at http://localhost:…"** (local models): start Ollama, LM Studio, llama.cpp or vLLM and load a
model, then check again. Use the address the server prints when it starts if it differs from the preset.

**"… refused the key (HTTP 401)"**: the key is wrong, expired, or for another service. Create a new key on the
provider's site and paste it again.

**"… did not list its models"**: some services do not publish a model list. Choose **Enter a model ID instead** and
type the model's ID exactly as the provider's documentation names it. Listing models never proves a model answers;
your first message is the real test.

**A key works elsewhere but not here**: a key is only sent to the address it was saved for. If you changed the
provider's address, enter the key again for the new address.

## Coding agents and the sandbox

**"bubblewrap is installed but cannot create a sandbox"**: your system does not allow unprivileged user
namespaces. On Ubuntu 23.10 and later, AppArmor can restrict them (`sysctl kernel.apparmor_restrict_unprivileged_userns`);
this release has not yet been verified on a real Ubuntu desktop. On other systems check
`sysctl kernel.unprivileged_userns_clone` (Debian) or `user.max_user_namespaces`. Without a working sandbox the coding agents stay off; conversation and planning still work.

**A coding agent shows as not signed in**: sign in with the agent's own official sign-in from **Connected
accounts**. Deciplain never reads or copies the agent's tokens.

## Choosing a project folder

**No folder dialog opens**: Deciplain uses `kdialog` (KDE), `zenity` (GNOME and others) or the desktop portal. Install
one of them, or register a folder from a terminal:
`deciplain cli project register --project-id my_project --workspace /path/to/folder --label "My project" --objective "What you want done"`.

## Updating, rolling back, uninstalling

**The uninstaller says Deciplain is still running**: a project's background worker is running. Stop the project in
Deciplain (or `deciplain cli run stop --project-id <id> --actor <your name>`), then run `deciplain uninstall` again.
Pausing is not enough: a paused worker keeps waiting.

**After an update something is wrong**: `deciplain rollback` returns to the previous version; your data is shared by
both.

## Reporting a problem

Open an issue on [GitHub](https://github.com/Boussenme/deciplain/issues) with what you did, what happened, what you expected, your Deciplain version and system, and the output of the diagnostics. Remove anything private. For security problems, follow the [Security policy](project/security-policy.md) instead.
