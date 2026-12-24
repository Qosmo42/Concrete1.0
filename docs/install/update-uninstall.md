# Update and uninstall

Updating and uninstalling never remove your projects, settings, history or keys.

## Which version do I have?

On Windows, **Settings → Apps → Installed apps** shows it under Deciplain. On macOS, select Deciplain in Applications
and choose **File → Get Info**. On Linux, run `deciplain version`. New releases are
announced on [GitHub Releases](https://github.com/Boussenme/deciplain/releases); you can choose **Watch → Custom →
Releases** on the repository to be notified. Deciplain itself never checks for updates and never contacts anything
you did not set up.

## Update

=== "Windows"

    Download the new installer and run it. It stops Deciplain's local server, replaces the application files and keeps
    your data. Background project work that was running stops with the server; start it again from **Project
    Controls**.

=== "macOS"

    Stop Deciplain's local server first, in **Terminal**:

    ```sh
    /Applications/Deciplain.app/Contents/MacOS/Deciplain --stop
    ```

    Then open the new disk image, drag Deciplain into Applications and choose **Replace**.

=== "Linux"

    Download the new release and run its `./install.sh`, exactly as for a first install.

    - The installer closes Deciplain's window server, installs the new version next to the old one, and switches to it.
    - Running background project workers keep running on the version they started with until they finish or you stop
      them. The old version stays installed for them.

    To return to the version that was in use before the last update (both stay installed), run:

    ```sh
    deciplain rollback
    ```

    Within the 0.1 series, data changes are additive, so the earlier version can still read your data.

## Uninstall

=== "Windows"

    **Settings → Apps → Installed apps → Deciplain → Uninstall**. The uninstaller stops Deciplain's server and removes
    the application. It keeps `%LOCALAPPDATA%\Deciplain` and your keys in Windows Credential Manager.

=== "macOS"

    Stop the server as shown above, then move Deciplain from Applications to the Bin. Your data stays in
    `~/Library/Application Support/Deciplain`, and your keys stay in the login Keychain.

=== "Linux"

    ```sh
    deciplain uninstall
    ```

    This removes the application, the command, the menu entry and the icons. If a project's background worker is still
    running, the uninstaller stops, tells you, and removes nothing. Stop the project in Deciplain first, or run
    `deciplain cli run stop --project-id <id> --actor <your name>`.

## Removing your data too

Uninstalling keeps your data on purpose, so a later installation finds everything again. To remove it as well, delete
the state folder yourself and remove Deciplain's keyring entries:

| System | State folder | Keys |
|---|---|---|
| Windows | `%LOCALAPPDATA%\Deciplain` | Credential Manager → Windows Credentials: entries starting with `luna-sol-orchestrator/` |
| macOS | `~/Library/Application Support/Deciplain` | Keychain Access → login: entries named `Luna/Sol Provider Credential …` and `Luna/Sol Trusted Device …` |
| Linux | `~/.local/state/deciplain` | KDE Wallet Manager, Seahorse ("Passwords and Keys") or KeePassXC: entries named `Luna/Sol Provider Credential …` and `Luna/Sol Trusted Device …` |

Your project folders are never removed.
