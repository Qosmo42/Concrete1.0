# `AGENTS.md` — `ani-cli` Anime Download & Troubleshooting Protocol (macOS)

This document defines the standard operating rules, verified index mappings, edge-case warnings, and recovery steps for AI coding/terminal agents assisting with downloading anime via `ani-cli` on macOS.

---

## 1. Environment & Tooling Assumptions
* **OS:** macOS (default target path: `$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>`).
* **Core Tool:** `ani-cli`
* **Required Dependencies:** `yt-dlp` and `ffmpeg` (used under the hood to fetch HLS/DASH streams and merge them into `.mp4` containers).
* **Updates:** If scraping or API endpoints break, update via `ani-cli -U` or `brew upgrade ani-cli`.

---

## 2. Standard Command Architecture
Always structure `ani-cli` commands using this pattern:

```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>" ani-cli -d [--dub] [-q <res>] [-S <index>] [-e <range>] "<anime title>"
```

### Key Flags Reference
* **`ANI_CLI_DOWNLOAD_DIR="..."`**: Always set explicitly so files do not dump into the current working directory. Use the library structure: `$HOME/Downloads/ANIME-BANK/library/<Anime Name>/<Season>/`.
* **`-d`**: Required for downloading (without `-d`, `ani-cli` launches a local media player instead).
* **`--dub`**: Include when English dub is requested; omit for subbed.
* **`-e <start>-<end>`**: Episode number or range (e.g., `-e 1-25` or `-e 23`).
* **`-q <res>`**: Video quality (e.g., `-q 1080p` or `-q 720p`).
* **`-S <index>`**: Auto-selects the *nth* search result (1-indexed) to bypass interactive `fzf` menus during automated runs.

---

## 3. Rules for Agents Handling Download Requests

**Media Buckets:** Maintain the anime library under these primary categories:
* **Anime** — Japanese animation
* **Donghua** — Chinese animation

When a user requests a title, identify whether it belongs in `Anime` or `Donghua` before choosing its library path:
`library/<Category>/<Anime or Donghua Title>/<Season>/`

1. **Always Check `memory.md` First:**
   Before starting any download, read `memory.md` in the ANIME-BANK root to verify what's already completed, what's in progress, and the verified `-S` search mappings. Do not re-download completed seasons/episodes.

2. **Update `memory.md` Upon Completion:**
   After a successful download, update `memory.md` with:
   - The anime, season, episode range, dub/sub status, and `-S` index used
   - Move any "In Progress" entries to "Completed"
   - Add any newly verified `-S` mappings

3. **Save Downloads into `library/<Anime Name>/<Season>/`:**
   Use the structured library path: `$HOME/Downloads/ANIME-BANK/library/<Anime Name>/<Season>/` so episode filenames from different seasons/series never collide.

4. **Run Background Jobs Sequentially via `scripts/download_anime.sh`:**
   For multi-episode or multi-season downloads, use the background worker script `scripts/download_anime.sh` which handles:
   - `caffeinate -i` to prevent macOS sleep
   - 3-attempt retry loop with 60-second cooldown for `curl exit 28` timeouts
   - Cleanup of `.vtt`/`.part` files on completion
   - Logging output to `logs/`
   - Run jobs sequentially (not in parallel) to avoid rate limiting

5. **Always Isolate Seasons/Parts in Subfolders:**
   Use dedicated folders (e.g., `library/Attack on Titan/Season 1/`, `library/Attack on Titan/Season 2/`) so episode filenames (`Episode 1.mp4`) from different seasons do not collide or overwrite each other.

6. **Never Assume `-S 2` is Season 2:**
   Search rankings often place compilation movies, specials, or spin-offs between Season 1 and Season 2. Always verify `-S` indices against known mappings in `memory.md` or run an interactive search first.

7. **Handling Unknown Episode Counts:**
   * For **hands-free automation**, pass `-e 1-999` (or `-e 1-100`). `ani-cli` downloads all available episodes and exits cleanly at the season finale without throwing an error.
   * For **interactive verification**, omit `-e` so the CLI displays exact episode bounds before prompting.

8. **Multi-Part Seasons Reset Episode Numbers:**
   Streaming sources split multi-cour seasons into separate entries (e.g., *Season 3* = 12 eps, *Season 3 Part 2* = 10 eps), resetting episode indexing to `1` for each part. Always index from `1` relative to the selected entry.

---

## 4. Pre-Download Metadata & Episode Count Verification (Jikan API)

**Whenever a user requests a NEW anime not yet listed under `Verified -S Mappings` in `memory.md`:**

1. **Run the verification script first:**
   ```bash
   ./scripts/verify_anime.sh "<anime_title>"
   ```
   This queries the Jikan v4 API (MyAnimeList) to retrieve the official season structure, chronological order, and exact episode counts for each TV season/cour.

2. **Cross-reference official seasons against `ani-cli` search results:**
   - Run an interactive `ani-cli` search (without `-d`) to list available entries for the title
   - Identify which search indices correspond to each official TV season/part from Jikan
   - Filter out compilation movies, recaps, spin-offs, or OVAs unless explicitly requested
   - Note: Multi-cour seasons (e.g., "Season 3 Part 1", "Season 3 Part 2") appear as separate entries in both Jikan and `ani-cli`

3. **Verify episode counts match:**
   - Compare Jikan's official `episodes` count for each season against `ani-cli`'s available episode range
   - **If `ani-cli` reports fewer episodes than Jikan, WARN the user before downloading** — we never under-download without explicit confirmation
   - If `ani-cli` reports more (rare), note the discrepancy; it may include specials or recaps

4. **Save verified data to `memory.md` BEFORE queuing:**
   - Add the verified `-S` indices and expected episode counts to the `Verified -S Mappings` section
   - Add a row to the `Secured Storage Inventory` table with status `⏳ Queued` and the expected count
   - Only then add jobs to `queue.md`

---

## 5. Storage Inventory Logging

**All agents must maintain the `Secured Storage Inventory` table in `memory.md`:**

- **When a new anime/season is verified and queued:** Immediately insert a row with status `⏳ Queued` (or `🔄 Downloading` once started) and the verified `Expected` episode count from Jikan.
- **When a download finishes:** Verify the actual `.mp4` file count on disk (`ls library/<Anime>/<Season>/*.mp4 | wc -l`), update `Secured Episodes` (format: `N / N (start-end)`), and change `Status` to:
  - `✅ Complete` — if actual count matches expected
  - `⚠️ Partial` — if fewer files exist than expected (note the gap)
- **Never create duplicate rows** for the same Anime + Season; always update the existing row in place.

**Auto-logger in `scripts/download_anime.sh`:** The script prints `INVENTORY_UPDATE: <Output Subfolder> | <mp4_count> MP4s secured` to its log on completion. Agents monitoring background jobs should sync the table row from this line.

---

## 6. Post-Download Count Check

After `scripts/download_anime.sh` finishes for a season:
1. Count actual `.mp4` files in `library/<Anime>/<Season>/`
2. Compare against the `Expected` column in `memory.md`'s inventory table
3. If counts match → mark `✅ Complete`
4. If short → mark `⚠️ Partial`, note missing episodes, and resume from `last_completed + 1`

---

## 7. Session Handoff, Recordkeeping & GitHub

**Treat every working session as part of the project's ongoing development log. Preserve the existing download workflow and purpose; these rules govern how agents document, verify, and hand off work.**

Before starting work, read this handoff file, `memory.md`, `queue.md`, the relevant verification entries, and any logs needed to understand the current state.

Whenever an agent completes a meaningful change or learns a durable fact, they **MUST** record it before moving on. Meaningful work includes:

1. **New `-S` search mappings, split-cour quirks, or missing dubs** for any anime
2. **New features, sources, download methods, script changes, bug fixes, workarounds, refactors, configuration changes, or dependency updates**
3. **New network/scraper behavior or errors**, including failed investigations, retry/resume outcomes, and source failures
4. **Anime downloads or tests**, whether they pass, partially succeed, or fail
5. **Documentation improvements and other durable findings** that help future agents avoid repeating work

**After each meaningful change:**
1. Update `memory.md` with a short, dated, factual note: what changed or was learned, why it matters, evidence/log path, and current outcome. Keep the inventory and verification tracker accurate.
2. Update `queue.md` whenever work is queued, started, partially completed, blocked, or completed.
3. Update this `agents.md` when script usage, flags, or workflow rules change. Update `README.md` or other directly related documentation when behavior or usage changes.
4. For every anime download or test, update the verification tracker in `memory.md` with title, source/provider (when known), tested episode range, date, status, tool/script version or commit, and concise notes. Preserve failed or partial records; never erase them when a later attempt succeeds. Track unresolved failures under **Known Issues / To Fix** and link the relevant log.
5. Verify the change when practical before committing. If work is incomplete or untested, say so plainly in the handoff and commit message. Do not push broken code to the main branch; use a feature branch for work in progress or clearly mark the change as work in progress.
6. Review `git status` and `git diff`; stage only files related to the logical change. Check that ignored files, downloads, logs, secrets, tokens, cookies, `.env` files, temporary files, and unrelated user changes are not staged. Ensure `.gitignore` excludes the download library and media files.
7. Make one focused commit per logical change with a clear conventional-style message, such as `fix: resume failed episode downloads` or `docs: record scraper timeout findings`. Never make empty commits or change files just to create activity. If unsure whether a change belongs in a commit, ask the user.
8. Push the commit to the intended working branch on GitHub after verifying the commit and remote. Never force-push. Do not create a repository or remote without explicit authorization.
9. If this workspace is not a Git repository, has no configured remote/authentication, or a commit/push fails, preserve the local updates and state the exact blocker. Do not claim a commit or push succeeded unless verified.
10. Before ending the session, leave a concise chronological handoff in `memory.md`: what was done, what remains in progress or broken, and the next step. Do not repeat existing notes unnecessarily.

Use short commit messages that say what changed and why; avoid vague messages such as `update` or `changes`. The commit history should reflect real project work, not artificial activity.

This keeps session history, operational documentation, and the GitHub record aligned without changing the project's purpose or repeating investigations.

---

## 8. Known Failure Modes, Warnings & Recovery Protocols

### Case A: `curl exit 28` / `Connection error: could not fetch ...` / `No sources found for dub!`
* **Cause:** Upstream host timeout or temporary IP rate-limiting triggered after downloading 15–25 consecutive episodes rapidly—**not** a missing dub or invalid search query.
* **Preventative Rule (Avoid Triggering Timeouts):**
  * For seasons longer than 15 episodes, split downloads into batches of **10–15 episodes** with a cooldown (`sleep 45`) between batches rather than requesting 25+ episodes in one continuous burst.
* **Clean Recovery Protocol (When a Timeout Occurs):**
  1. **Audit completed files first:** Inspect the target directory (`ls -lh`) to find the highest-numbered valid `.mp4` (confirming normal file size and no matching `.part` file). Never re-download completed episodes.
  2. **Cooldown & Resume:** Wait **45–60 seconds** for rate limits to clear, then resume strictly from `last_completed + 1` (e.g., if `Episode 22.mp4` finished and `23` failed, run `-e 23-25`).
  3. **Automated Retry Wrapper (For Unattended Runs):** Wrap unattended commands in a bounded retry loop with a 60-second backoff:
     ```bash
     for attempt in 1 2 3; do
       ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1" ani-cli -d --dub -S 1 -e 23-25 "attack on titan" && break
       echo "Timeout hit (attempt $attempt). Cooling down 60s before retrying..."
       sleep 60
     done
     ```
  4. **Endpoint Refresh:** If all 3 attempts fail with `curl exit 28` or scraper errors, update `ani-cli` (`ani-cli -U` or `brew upgrade ani-cli`) before retrying.

### Case B: Leftover `.ts`, `.m4s`, `.part`, `.ytdl`, or `.vtt` Files in Output Folder
* **Cause:**
  * `.part` / `.ts` / `.m4s` / `.ytdl` files indicate an interrupted download before `ffmpeg` merged the stream into `.mp4` (`[FixupM3u8]`).
  * `.vtt` files are external WebVTT subtitle tracks downloaded alongside the video.
* **Agent Action:**
  1. Re-run the exact same `ani-cli` command for that episode range (`yt-dlp` resumes partial fragments automatically and merges them upon completion).
  2. Once target `.mp4` files are verified complete, clean up temporary artifacts:
     ```bash
     rm -f <target_dir>/*.part <target_dir>/*.ytdl <target_dir>/*.vtt
     ```
  3. If fragments never merge into `.mp4` after 100% download, verify `ffmpeg` is installed (`which ffmpeg` / `brew install ffmpeg`).

---

## 8. Verified Reference Map: *Attack on Titan* (English Dub)

When querying `"attack on titan"` with `--dub`, use these verified `-S` indices and episode ranges (skipping `-S 2`, which is the compilation movie *The Last Attack*):

| **Season / Part** | **Exact Search Entry** | **`-S` Flag** | **Episode Range (`-e`)** | **Recommended Folder** |
|---|---|---|---|---|
| **Season 1** | `1 Attack on Titan` | `-S 1` | `-e 1-25` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1` |
| **Season 2** | `3 Attack on Titan Season 2` | `-S 3` | `-e 1-12` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 2` |
| **Season 3 (Part 1)** | `4 Attack on Titan Season 3` | `-S 4` | `-e 1-12` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 1` |
| **Season 3 (Part 2)** | `5 Attack on Titan Season 3 Part 2` | `-S 5` | `-e 1-10` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 2` |
| **Final Season (Part 1)** | `6 Attack on Titan: Final Season, Part 1` | `-S 6` | `-e 1-16` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 1` |
| **Final Season (Part 2)** | `7 Attack on Titan: Final Season, Part 2` | `-S 7` | `-e 1-12` | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 2` |
| **Final Season (Part 3)** | `8 Attack on Titan: The Final Season Part 3` | `-S 8` | `-e 1-2` *(or `1-7`)* | `$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 3` |

### Optional Spin-Offs / OVAs (Same Search Query)
* **`-S 9`**: *Attack on Titan: No Regrets* (`-e 1-2`)
* **`-S 10`**: *Attack on Titan OVA* (`-e 1-3`)
* **`-S 11`**: *Attack on Titan: Lost Girls* (`-e 1-3`)
* **`-S 12`**: *Attack on Titan: Junior High* (`-e 1-12`)

### Rate-Limit-Safe Batch Command (Seasons 2–4)
```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 2" ani-cli -d --dub -S 3 -e 1-12 "attack on titan" && sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 1" ani-cli -d --dub -S 4 -e 1-12 "attack on titan" && sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 2" ani-cli -d --dub -S 5 -e 1-10 "attack on titan" && sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 1" ani-cli -d --dub -S 6 -e 1-16 "attack on titan" && sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 2" ani-cli -d --dub -S 7 -e 1-12 "attack on titan" && sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Final Season Part 3" ani-cli -d --dub -S 8 -e 1-2 "attack on titan"
```