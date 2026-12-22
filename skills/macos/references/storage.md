# Measure storage and plan cleanup

Start with the intended volume, a bounded local folder, the goal and exclusions. Distinguish “find 10 GB of candidates” from “get me to 10 GB free”. For the latter, subtract current available bytes from the target and stop if already met. A space goal alone does not identify which personal files may be discarded. For audit requests stop at a report.

Use the bundled [macos-storage](../scripts/macos-storage) with Python 3.9+ on macOS. Run it from the installed skill's scripts directory or use its absolute path. Every command is read-only. No recovery data or filenames are saved. Keep paths, review IDs and any private working notes local.

## Check the volume

Use `macos-storage status "$folder"` with an absolute physical path to an existing directory. Select the actual destination for a download or installation. Check external volumes separately. Record available bytes, time and the volume privately. A volume name can be reused after a disconnect. Never add free-space numbers for APFS volumes sharing capacity.

If Python is unavailable, use `df -k "$folder"` and record available KiB. For startup data on modern macOS check `df -k /System/Volumes/Data`. In System Settings → General → Storage, let the categories finish calculating. The system may count purgeable space differently. A broad storage question can start here without a scan.

## Rank local files

First check in Finder that the target is local and outside synced folders, managed libraries and backups. Desktop and Documents can be synced even when their paths look local. For a known synced folder skip the scanner and use the owning service's workflow below. If the user excludes personal files, select an explicitly eligible folder or stop at category guidance. A file extension cannot establish that something is disposable.

For example, after confirming a local Downloads folder, run these commands with the same scope on each pass.

```sh
folder="$HOME/Downloads"
macos-storage scan "$folder" --exclude Work --limit 10
macos-storage plan "$folder" --exclude Work --category installers --category archives --older-than 30 --target 10GB
```

- `scan` counts matching regular files, sums allocated bytes by extension category and ranks the largest files. Use `--minimum 100MiB` for an allocation threshold. The default omits zero allocations. `--older-than` uses modification age in 24-hour days. Old files may still be in use.
- `plan` additionally skips other owners. It proposes a largest-first selection up to the target or the row limit. Without a target it returns the top matches. `--limit` defaults to 20 and accepts 1–1000. The scan covers the entire eligible tree even when few rows are shown. Repeat `--exclude` with exact relative file or directory paths, without trailing slashes or wildcards. Matching ignores case and Unicode normalization.
- Sizes use whole numbers with decimal units such as GB or binary units such as GiB. `matched_bytes` includes the ranked files. Never add those totals together. `shortfall_bytes` is the gap for the ranked selection only. Increase the limit if needed, keeping the exclusions intact.
- Use `--paths` only for private review. Inspect the actual files with the user before proposing any move. Add `--check "$review_id"` to the same plan with the previous review ID just before acting. A nonzero exit or missing review ID means stop and inspect. A check compares the ranked paths, identities, sizes and timestamps, not content, consent, cloud state or unrelated files. Review each item again at the point of action.

The scanner uses file metadata. It skips symbolic links, other devices, hard-linked files, hidden entries, common protected trees, recognized library and app packages and items flagged dataless. These checks cannot identify all cloud providers, packages or shared blocks. Never use them to justify a broader scan. Inspect skip counts. Any read error, changed directory during opening or depth beyond 64 levels can leave incomplete coverage. Report gaps without treating missing data as zero or requesting blanket access. For a confirmed local tree without exclusions, `du -x -k -d 1 "$folder"` is a coarser fallback. The parent includes its children. Review errors and avoid disclosing filenames.

## Choose a recovery path

| Candidate | Authorized action and verification | Recovery |
| --- | --- | --- |
| Local file | Confirm ownership, backup, current identity and that no app needs it. Keep a private list of original paths. Move only the selected items to Finder Trash. Verify each move individually. | In Trash select only the moved items and use File → Put Back. Check the original location first. Resolve conflicts without replacing newer work. |
| iCloud Drive download | Confirm sync has completed and offline use is unnecessary. Respect Keep Downloaded and exclusions. Use Finder → Remove Download when offered. Check the item remains listed in iCloud. Deleting a synced item can remove it on other devices. | Use Download Now with a connection and enough space. Verify local availability and restore any changed pinning choice. |
| App, library or backup | Use [Apps](apps.md) for software. Use the owning tool for Photos, backups and offline media. Check the selected library, retention and any sync effects. | Confirm reinstall source or recoverable backup first. Reinstalling may leave personal data unrestored. |
| Storage recommendation | Inspect the precise option under General → Storage. Explain cloud capacity, availability and automatic deletion effects. Record its prior state and where to disable it before enabling. | Restore the prior choice. Turning off automatic deletion cannot recover deleted files. |

Avoid bulk deletion of Library, caches, snapshots, System Data or package contents. Do not follow links into other trees. If a move fails halfway, stop, reconcile the moved subset and restore only those items when rolling back. Leave unrelated Trash alone. Permanent deletion needs explicit scope and a recovery copy where necessary.

## Verify the outcome

Repeat the same available-space measurement on the same volume. Report the measured delta separately from estimated allocation, the remaining target, skipped items and recovery steps. Trash, snapshots, open files and APFS clones can retain blocks. Other activity can change the total. If space did not increase, report that directly and leave permanent deletion pending.

See Apple's [Storage settings](https://support.apple.com/guide/mac-help/mchl3d437fbc/mac), [iCloud downloads](https://support.apple.com/guide/mac-help/mchl1a02d711/mac) and [Trash recovery](https://support.apple.com/guide/mac-help/mchlp1093/mac).
