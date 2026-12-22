# Manage Mac applications

Identify the app, publisher, edition, version and intended account. A request to install an app may already be satisfied. Look for an existing copy first. For terminal colors rather than an install, see [terminal selection](appearance.md#terminal-selection-and-colors). For a free-space goal, use [Storage](storage.md) on the affected volume before and after the operation.

## Inventory and ownership

Run the bundled [macos-apps](../scripts/macos-apps) as the desktop user with Python 3.9+. Examples assume the skill's scripts directory is on PATH. Keep full paths, identifiers and inventory private. Give the user a summary for the requested apps.

| Command | Evidence and limits |
| --- | --- |
| `macos-apps list` | Read top-level bundles in /Applications and ~/Applications. Inspect bundle names, identifiers, versions and App Store receipt hints. Check nested folders, external volumes and custom destinations separately. |
| `macos-apps info firefox` | Compare the installed Homebrew cask record and its app artifact with matching filenames. Replace firefox with an exact cask token. |
| `macos-apps outdated` | Inspect Homebrew's outdated casks. Self-updating and latest-version casks can be omitted. An empty list cannot establish that every Mac app is current. |

Check the actual app in Finder → Get Info. A matching name, receipt or catalog entry is a clue. Confirm ownership using installation history, the publisher, the cask's actual destination or the App Store account. Resolve renamed copies and competing package managers before changing anything. Treat an unreadable directory or bundle as missing evidence. If access is denied, use Finder or report what remains unknown. Avoid changing permissions to complete an inventory.

Check the installed OS with `sw_vers -productVersion` and the Mac's processor in About This Mac. Check release compatibility, licensing, data migration and pending work. For a running app, save work and arrange a clean quit when needed. Record the current version and source privately. If the user needs rollback, confirm availability of the prior installer and a compatible backup before updating.

## Homebrew casks

Use the existing Homebrew installation. Review `brew info --cask TOKEN` and the cask definition for publisher URLs, dependencies, caveats, helpers, uninstall actions and scripts. Homebrew can contact remote services and cache metadata even during inspection. A plan checks local conditions and prints the command. It cannot simulate installation scripts or all dependency effects.

| Goal | Preview for one confirmed token | Check before proceeding |
| --- | --- | --- |
| Install | `macos-apps install TOKEN --dry-run` | No installed record or conflicting copy. Check other channels and locations too. |
| Update | `macos-apps upgrade TOKEN --dry-run` | Installed record, one matching bundle and the intended edition. Check whether the app updates itself. |
| Remove | `macos-apps remove TOKEN --dry-run` | Confirm the exact bundle and inspect uninstaller effects on user data and shared components. |

For a requested batch, make a list by installation channel. Preview each token individually. Omit `--dry-run` only for authorized operations. Recheck each result before continuing. Never substitute an unqualified upgrade, cleanup or `--zap`. Keep documents, preferences and support files unless cleanup was requested. Leave passwords and approval dialogs to the user.

The CLI supports one straightforward app artifact per cask. It stops on unsupported artifacts, conflicting app records, linked bundles, unreadable bundle metadata or custom HOMEBREW_CASK_OPTS. For an existing target it also checks the receipt hint and requires a unique bundle identifier. Use the confirmed owning tool manually for other cases. Homebrew auto-update, install cleanup, automatic dependency removal and installed-dependent checks are disabled for the subprocess. Dependencies and vendor scripts can still change other components. Stop if those effects exceed scope.

## Other channels

- **App Store.** Use the product page for installation. For updates choose Updates and select just the named app. Avoid Update All for a single target. Let the user handle purchases and sign-in. Verify the version in Get Info. If the app is unavailable in this account or region, report that constraint.
- **Publisher.** Prefer the app's built-in updater. For a direct download use the publisher's official instructions for the correct edition and processor. Verify the developer and package source. Respect Gatekeeper and device management. Follow the vendor's instructions for installer packages, helpers, drivers, extensions or required restarts.
- **Removal.** Prefer the documented uninstaller when available. For an ordinary standalone bundle without one, quit cleanly and move the exact bundle to Finder Trash. Keep unrelated copies, data and Trash contents intact. Removing a bundle may leave a subscription or background helper active.

## Verify and recover

After a successful Homebrew command the CLI rereads the cask record and inventory. Check the observed bundle version and actual destination. An unchanged version can mean no update was available. A changed record alone cannot prove the app launched successfully. Check the running version after a permitted relaunch. For removal, confirm that the selected copy is gone and protected data remains. Report pending restarts, blocked actions and unverified effects.

If Homebrew fails, the CLI attempts to report the remaining record. Inspect the bundle again before retrying. Partial installs can leave helpers or files behind. Use the owning channel to reverse only confirmed additions. If a standalone app remains in Trash and the former location is free, use Put Back and verify its version. Otherwise check the original installer or purchase history. Reinstalling can yield a newer build. Restore migrated data only from a confirmed compatible backup and preserve newer work.

See [Apple's uninstall guidance](https://support.apple.com/en-us/102610) and the [Homebrew manual](https://docs.brew.sh/Manpage).
