# ANIME-BANK Memory — Persistent State & Progress Tracker

This file tracks completed downloads, active background jobs, verified `-S` search mappings, and the secured storage inventory for the ANIME-BANK library.

## Media Buckets

- **Anime** — Japanese animation
- **Donghua** — Chinese animation

Use `library/<Category>/<Title>/<Season>/` for new downloads.

---

## 📦 Secured Storage Inventory

| Anime Title | Season / Part | Audio | Secured Episodes | Expected | Status | Storage Path |
|-------------|---------------|-------|------------------|----------|--------|--------------|
| **Attack on Titan** | Season 1 | Dub | 25 / 25 (1-25) | 25 | ✅ Complete | library/Attack on Titan/Season 1/ |
| **Attack on Titan** | Season 2 | Dub | 12 / 12 (1-12) | 12 | ✅ Complete | library/Attack on Titan/Season 2/ |
| **Attack on Titan** | Season 3 Part 1 | Dub | 12 / 12 (1-12) | 12 | ✅ Complete | library/Attack on Titan/Season 3 Part 1/ |
| **Attack on Titan** | Season 3 Part 2 | Dub | 10 / 10 (1-10) | 10 | ✅ Complete | library/Attack on Titan/Season 3 Part 2/ |

---

## Completed Downloads

| Anime | Season / Part | Episodes | Language | `-S` Index | Location |
|-------|---------------|----------|----------|------------|----------|
| Attack on Titan | Season 1 | 1-25 | English Dub | `-S 1` | `library/Attack on Titan/Season 1/` |
| Attack on Titan | Season 2 | 1-12 | English Dub | `-S 3` | `library/Attack on Titan/Season 2/` |
| Attack on Titan | Season 3 Part 1 | 1-12 | English Dub | `-S 4` | `library/Attack on Titan/Season 3 Part 1/` |
| Attack on Titan | Season 3 Part 2 | 1-10 | English Dub | `-S 5` | `library/Attack on Titan/Season 3 Part 2/` |

---

## Verification Tracker

| Anime / Part | Source / Provider | Episodes Tested | Date | Status | Tool Version | Notes |
|--------------|------------------|-----------------|------|--------|--------------|-------|
| Attack on Titan / Season 1 | ani-cli (provider not recorded) | 1-25 | 2026-12-12 | ✅ Verified working | Not recorded | 25 MP4s secured. |
| Attack on Titan / Season 2 | ani-cli (provider not recorded) | 1-12 | 2026-12-12 | ✅ Verified working | Not recorded | 12 MP4s secured after retrying curl exit 28 failures. |
| Attack on Titan / Season 3 Part 1 | ani-cli (provider not recorded) | 1-12 | 2026-12-18 | ✅ Verified working | Not recorded | 12 MP4s secured on first attempt. |
| Attack on Titan / Season 3 Part 2 | ani-cli scraper (`hianime.fm`, then `miruro.cx`; media host not recorded) | 1-10 | 2026-12-19 | ⚠️ Partial | 5.1.8, then 5.2.4 | Episodes 1-5 secured. Episode 6 lookup timed out; three resume attempts failed on `miruro.cx/search` with curl exit 28. Direct endpoint probe returned HTTP 403. Episodes 6-10 remain pending; see `logs/download_20261219_141008.log` and `logs/download_20261219_222928.log`. |
| Attack on Titan / Season 3 Part 2 | ani-cli (`miruro`) | 6 | 2026-12-21 | ✅ Verified working | 5.2.4 | Replaced the invalid 218 MB Episode 6 file; new 510 MB MP4 passes `ffprobe` and is 1436 seconds long. Episodes 7-10 remain pending. |
| Attack on Titan / Season 3 Part 2 | ani-cli (`miruro`) | 7-10 | 2026-12-21 | ✅ Verified working | 5.2.4 | Resumed episodes 7-10 successfully on attempt 1. All 10 MP4s pass `ffprobe`; no `.part`, `.ytdl`, or `.vtt` artifacts remain. |

### Known Issues / To Fix

- No unresolved download issues for Attack on Titan / Season 3 Part 2.

## In Progress / Active Jobs

No active download jobs.

---

## Verified `-S` Search Mappings

### Attack on Titan (English Dub)
| Season / Part | Search Entry Title | `-S` Index | Episode Range | Status |
|---------------|-------------------|------------|---------------|--------|
| Season 1 | `1 Attack on Titan` | **1** | 1-25 | Completed |
| Season 2 | `3 Attack on Titan Season 2` | **3** | 1-12 | Completed |
| Season 3 Part 1 | `4 Attack on Titan Season 3` | **4** | 1-12 | Completed |
| Season 3 Part 2 | `5 Attack on Titan Season 3 Part 2` | **5** | 1-10 | Completed |
| Final Season Part 1 | `6 Attack on Titan: Final Season, Part 1` | **6** | 1-16 | Pending |
| Final Season Part 2 | `7 Attack on Titan: Final Season, Part 2` | **7** | 1-12 | Pending |
| Final Season Part 3 | `8 Attack on Titan: The Final Season Part 3` | **8** | 1-2 (or 1-7) | Pending |

### Optional Spin-Offs / OVAs (Same Search Query)
| Title | `-S` Index | Episode Range | Status |
|-------|------------|---------------|--------|
| Attack on Titan: No Regrets | **9** | 1-2 | Pending |
| Attack on Titan OVA | **10** | 1-3 | Pending |
| Attack on Titan: Lost Girls | **11** | 1-3 | Pending |
| Attack on Titan: Junior High | **12** | 1-12 | Pending |

> **Note:** `-S 2` is the compilation movie *The Last Attack* - skip for seasonal downloads.

---

## Update Log

- **2026-12-12**: Initialized ANIME-BANK structure. Season 1 (Episodes 1-25, English Dub, `-S 1`) moved to `library/Attack on Titan/Season 1/`. Cleaned up `.vtt` files. Created `queue.md`, `scripts/download_anime.sh`, `scripts/verify_anime.sh`, `scripts/verify_anime.py`, and updated `agents.md`/`README.md` with new library paths.
- **2026-12-12**: Season 2 (Episodes 1-12, English Dub, `-S 3`) downloaded to `library/Attack on Titan/Season 2/` — 12/12 MP4s (5.6 GB). Required 3 attempts (curl exit 28 on attempts 1-2, recovered via 60s cooldown retry loop). Output-based timeout detection in `download_anime.sh` worked as designed.
- **2026-12-18**: Season 3 Part 1 (Episodes 1-12, English Dub, `-S 4`) downloaded to `library/Attack on Titan/Season 3 Part 1/` — 12/12 MP4s. Completed successfully on attempt 1.
- **2026-12-19**: Season 3 Part 2 Episodes 1-5 (English Dub, `-S 5`) secured; attempts to continue through Episode 10 failed after scraper timeouts. `ani-cli` was updated from 5.1.8 to 5.2.4. See the Verification Tracker and linked logs; Episodes 6-10 remain blocked.
- **2026-12-20**: Expanded agent handoff rules to require dated records, verification status, focused commits, and GitHub pushes when configured. Added ignore rules for downloaded media and raw logs, and made `verify_anime.sh` resolve its Python helper relative to the clone. The GitHub repository lookup timed out; local Git is now initialized, but no remote/push is configured yet.
- **2026-12-21**: Added **Donghua** to the project’s anime bucket categories. Donghua downloads belong under `library/Donghua/<Title>/<Season>/`; Japanese animation remains under `library/Anime/<Title>/<Season>/`.
- **2026-12-21**: Replaced the invalid Attack on Titan Season 3 Part 2 Episode 6 file. The new 510 MB MP4 passed `ffprobe`; Episodes 1-6 are secured and Episodes 7-10 remain pending. Download log: `logs/download_20261221_110426.log`.
- **2026-12-21**: Completed Attack on Titan Season 3 Part 2 Episodes 7-10 using `-S 5` in one attempt. All 10 MP4s pass `ffprobe`, and the inventory is now complete. Download log: `logs/download_20261221_114019.log`.

---

## 📝 Agent Notes & Discoveries

- **2026-12-12:** Jikan v4 API (api.jikan.moe) timed out during initial verification test; verify network access or add AniList GraphQL fallback if Jikan remains unreachable.
- **2026-12-12 (AoT Season 2):** Season-long downloads (~12 eps, 5.6 GB) reliably hit `curl exit 28` mid-run even within a single `ani-cli` invocation; the 60s-cooldown retry loop in `scripts/download_anime.sh` resumes cleanly (`yt-dlp` re-fetches already-merged episodes quickly). Expect 2-3 attempts for a 12-episode season; keep `MAX_ATTEMPTS=3`.
- **2026-12-19:** Fixed `scripts/download_anime.sh` to default `ANIME_BANK_ROOT` to the project directory instead of a separate `$HOME/Downloads/ANIME-BANK` copy; `ANIME_BANK_ROOT` can still override it explicitly.
- **2026-12-19:** `ani-cli` upgraded from 5.1.8 to 5.2.4. The Season 3 Part 2 resume reached `miruro.cx` but received curl exit 28 across 3 attempts; direct reachability returned HTTP 403. Episodes 1-5 remain complete and episodes 6-10 are pending.