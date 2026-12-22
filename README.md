**English** · [Русский](README.ru.md)

# VODKA Mod Updater

An unofficial Windows x64 companion for [VODKA](https://github.com/skuza-oss/vodka). Check installed mods, review changed files and choose between local development and GitHub updates. See [the original proposal](https://github.com/skuza-oss/vodka/issues/4740).

**[Download Setup](https://github.com/Kelltomal/VODKA-Mod-Updater/releases/latest/download/VODKA-Mod-Updater-Setup.exe)** · [Portable ZIP](https://github.com/Kelltomal/VODKA-Mod-Updater/releases/latest/download/VODKA-Mod-Updater-portable-win-x64.zip) · [Release notes](https://github.com/Kelltomal/VODKA-Mod-Updater/releases/latest)

## What's new in 0.1.3

**Automatic updates are still optional.** In **AutoUpdate.cmd** mode, verified packages update automatically. The updater asks before adding or replacing `ViceHook.dll`, `xinput1_4.dll`, `vise_core.dll` or `hid.dll`. Choose **Skip** to leave that entire package untouched and continue with the others.

Run **ReviewUpdates.cmd** to approve each package before installation. Use **Scan.cmd** to check versions without installing updates or launching VODKA.

![VISE update with DLL options and a summary of file changes](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/update-en.png)

### Keep your existing DLLs

When a package would replace existing DLLs, choose **Keep my DLLs**. Open **View files** to check the list, then click **Update**. If nothing else needs updating, click **Save choice**. The updater excludes those DLLs from future updates. Missing DLLs still install from the package. Older DLLs may be incompatible with newer mods.

To resume updates, open **Mod files**, select the excluded file and click **Exclude / include**. For a manually linked file, choose **GitHub updates** again.

<details>
<summary>Example with three DLLs kept and one new file</summary>

![Keep my DLLs selected](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/keep-en.png)

![New files and libraries that will stay unchanged](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/files-en.png)

</details>

<details>
<summary>Compare SHA-256 checksums</summary>

Open **SHA-256 checksums**. Compare the downloaded ZIP digest with the archive digest on GitHub. Extracted files have separate hashes. A match confirms download integrity but cannot establish publisher identity.

![Package SHA-256 and individual file hashes](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/hashes-en.png)

</details>

Screenshots show sample data. Versions and checksums are illustrative.

## Switch to Russian

Open **Mod files → Language • config.ini**, or press **Win + R** and enter `%LOCALAPPDATA%\Kelltomal\VODKA-Mod-Updater\config.ini`. Setup or the first run creates this file. Under `[interface]`, change the existing language line and save the file.

```ini
[interface]
language = ru
```

Restart the updater. Use `language = en` for English, the default. The setting is shared by installed and portable copies under your Windows account. Reinstalling keeps your choice.

## Install on Windows x64

### 1. Install the updater

Close VODKA and the game. Download **VODKA-Mod-Updater-Setup.exe** from the [latest release](https://github.com/Kelltomal/VODKA-Mod-Updater/releases/latest). It includes the updater and needs no Python installation or administrator rights. The Windows build is unsigned.

Run Setup. Check the folder it found or click **Browse** and select **vodka-launcher.exe**. Leave the checkbox selected for automatic updates, or clear it to check versions only. Click **Install**. Setup saves a copy of your existing VODKA desktop shortcut.

![Setup with the VODKA folder, automatic updates checkbox and Install button](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/setup-en.png)

### 2. Create the shortcut manually only if you chose the portable ZIP

**Skip this step if you used Setup.** Extract **VODKA-Mod-Updater-portable-win-x64.zip** to a permanent folder. Run **CreateShortcut.cmd**, verify the VODKA folder and click **Create shortcut**. Keep the extracted folder in place. Run the same command again to change the folder or update mode.

![Portable shortcut tool showing Create shortcut](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/shortcut-en.png)

### 3. Check your mods and launch VODKA

Open **VODKA** on the desktop. The updater checks installed packages and then opens the launcher. Start the game as usual. For a check without starting VODKA, run **Scan.cmd** from the updater folder.

![Example of the mod check with versions, sources and status for ten packages](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/mod-check-en.png)

The screenshots use an example folder and sample mod profiles. Results depend on your installation. Back up your mods before enabling automatic updates.

### 4. Review missing or modified files

Select **Mod files**. If the updater finds a mismatch, it pauses and shows which files differ. Select a package and then the affected files. Use **Repair selected** and confirm to restore those files from the verified release. Modified files are backed up first. Use **Exclude / include** for intentional changes or missing optional scripts. For an unknown version, compare it manually with the official release. The updater will not guess which files to replace.

![File review showing a missing script and a modified script with Repair selected](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/repair-en.png)

### 5. Keep a local project or switch to GitHub

In **Mod files**, select a package or an additional file and click **Local development**. The updater remembers this choice for the installation and skips its updates. Select **GitHub updates** to resume checks. Built-in packages return to their original repository. For your own file, enter or change the public GitHub repository URL and click **Check release**.

![A local script selected with GitHub updates available](https://raw.githubusercontent.com/Kelltomal/VODKA-Mod-Updater/main/local-en.png)

For a custom file the latest release needs a matching filename or one ZIP containing exactly one file of that name. A published SHA-256 digest is required. Review the repository and release before confirming any replacement. A different file is not necessarily newer. Custom files are never silently replaced. Use **Done** to return to the main window.

## Upgrade or uninstall

Close the updater and rerun Setup to upgrade or change settings. To uninstall, open **Windows Settings → Apps → Installed apps → VODKA Mod Updater**. If the shortcut still targets the installed updater, the uninstaller restores your previous shortcut when a backup exists. For portable installations, remove the shortcut manually. Your mods and settings remain in place.

The original shortcut backup is stored at `%LOCALAPPDATA%\Kelltomal\VODKA-Mod-Updater\Original-VODKA.lnk`.

## Other entry points

| Entry point | Behavior |
| --- | --- |
| Scan.cmd | Check versions and show results without updating mods or launching VODKA. Close the window when done. |
| VODKA-Mod-Updater.exe | Check versions and open VODKA. Remembers your chosen folder. |
| AutoUpdate.cmd | Opt in to applying supported updates, then launch VODKA. Close the game first. |
| ReviewUpdates.cmd | Review each package before installation, then open VODKA. |
| ChooseFolder.cmd | Choose a different VODKA folder and run a normal check. |

Only use a trusted installation. The build is unsigned. No game, mods or launcher binaries are bundled. To stop using the updater, launch VODKA directly.

## How detection works

The local baseline contains SHA-256 fingerprints and relative paths derived from ten public releases. A first match requires all tracked files for a package. Only a baseline match or a previous verified installation managed by this app can enter the update path. Missing versions and customized installations can show **Not detected** or **Unknown version**. This does not mean a mod is absent. A local change to a tracked file blocks replacement.

The [PortWatch feed](https://portwatch-vi.xyz/data/mods.json) is cached for six hours. Known packages are matched by repository. Additional files are checked for unique names and embedded repository URLs. These hints appear in the file report and cannot trigger installation. No local file contents are sent to PortWatch. GitHub remains the source of release downloads. Additional scripts can be linked to a public GitHub release manually.

| Project | Baseline |
| --- | --- |
| [VISE](https://github.com/letilav0/VISE) | 0.9.1 |
| [Real Garages VI](https://github.com/korpsicle/real-garages-vi) | 0.10.2 |
| [Enhanced Triggers](https://github.com/kGierek/enhanced-triggers) | 0.1.86 |
| [HUD Meters](https://github.com/bwcon/vice-hud-meters) | 1.1.3 |
| [Phone Kit](https://github.com/dazacode/phone-kit) | 0.3.0 |
| [NativeQuit](https://github.com/0xAuro/NativeQuit) | 0.2.2 |
| [TrueKeys](https://github.com/FiveNine/truekeys) | 0.6.2 |
| [Achievements](https://github.com/Sumo1433/SumoNoir-Achievements) | 3.2.0 |
| [Dispatch Life](https://github.com/HUKZSH/Dispatch-Life) | 4.3.0 |
| [DualSense Audio](https://github.com/Gooreek/VI-DualSense-Audio) | 0.6.4 |

The VISE profile targets game build 1.0.2.1 with five active Luau examples, including Alt+Y for the Leonida tour and Alt+D for the speed tracker. Standard VISE installations without those scripts will not match this specific profile.

## Limits and recovery

GitHub checks rely on release page formats, asset names and published SHA-256 digests. Updates require the expected ZIP layout. Verification of the download does not establish runtime compatibility. Back up your installation before opting in. Auto mode can replace executable plugins. Updates cover mapped files only and do not remove obsolete files. This prototype has no universal dependency resolver.

State is stored under %LOCALAPPDATA%\Kelltomal\VODKA-Mod-Updater in a per-installation directory. See history.log, detected.txt and backups. Each backup contains previous versions of changed files and a list of paths. The updater attempts recovery after a failed write and checks for interrupted transactions on the next normal start.

## Build from source

Use 64-bit Python 3.13 on Windows with Tk support. In the source folder run the following in Command Prompt.

```bat
python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
build.cmd
```

The executable is produced in dist. Run from source with `python updater.py --scan`. To produce a local detection report without opening the game, run `python updater.py --scan --report "D:\Games\VODKA"` with your actual path.

The implementation was prepared with OpenAI Codex. The banner is AI-generated. This project is independent of the VODKA and PortWatch maintainers.

## Publishing each release

Set the version in Setup.cs. After build.cmd, run `powershell -NoProfile -File .\package.ps1`. This builds and tests Setup, packages the portable ZIP and generates **release/RELEASE.md** from **INSTALL.md** with current SHA-256 hashes. Include the generated notes in every release. Use **PublishRelease.cmd** with a matching published tag after signing in to GitHub CLI. Keep both sets of screenshots in the repository. The packaging script checks that every screenshot is present before building the release notes.
