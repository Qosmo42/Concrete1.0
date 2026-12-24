## Sorne __VERSION__ — install it like a normal app

No Python, Homebrew, Xcode or terminal needed any more. Pick whichever method suits you:

### Windows 10/11
| Method | How |
|---|---|
| **One line (no SmartScreen prompt)** | Open PowerShell and run: `irm https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.ps1 \| iex` |
| **Installer** | Download **`Sorne-Setup-x64.exe`** below and run it. Windows SmartScreen will warn about an unknown publisher (the app is not code-signed): click **More info → Run anyway**. Per-user install, no admin rights. |
| **Portable** | Download `Sorne-__VERSION__-windows-x64-portable.zip`, unzip anywhere, run `Sorne.exe`. |

### macOS (Apple Silicon)
| Method | How |
|---|---|
| **One line (no Gatekeeper prompt)** | In Terminal: `curl -fsSL https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.sh \| bash` |
| **DMG** | Download `Sorne-__VERSION__-macos-arm64.dmg`, drag **Sorne** to Applications. First launch: System Settings → Privacy & Security → **Open Anyway** (the app is not notarized). |
| **ZIP** | `Sorne-__VERSION__-macos-arm64.zip` — same app, zipped. |

Developers can still install from source (see the README).

### First launch
Sorne asks for your **Anthropic API key** and a **GitHub token** in its own window, stores them in the Keychain / Windows Credential Manager and prepares the cloud sandbox. No terminal.

### Heads-up about security prompts
These builds are **unsigned** (no Apple/Microsoft developer certificate), and PyInstaller-built apps are sometimes flagged by antivirus heuristics. The one-line installers avoid the browser-download warnings; checksums are in `SHA256SUMS.txt`, and everything is built from this repository by GitHub Actions (see the workflow run linked to this release).

### What's inside
- Three-column workspace: projects & chats · continuous chat with the list-price cost after every reply · diff / environment / pull-request inspector.
- Works with any GitHub repository; configurable pre-PR check command; Git LFS blobs are skipped, optional sparse-checkout.
- Turbo and Audit-only modes, Sonnet/Opus selector, archive/delete for chats and projects, optional Tailscale phone access with a PIN.
- No GitHub CLI required any more (uses the GitHub API with your token).

### Verification
CI runs on macOS, Windows and Ubuntu. The release workflow smoke-tests the built panel on macOS and Windows and silent-installs the Windows installer on a clean runner. **Not verified:** the Windows GUI window itself and a first launch on a clean Mac through Finder.

Unofficial project, not affiliated with Anthropic. MIT licensed.
