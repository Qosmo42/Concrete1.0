# `ani-cli` Download Guide (macOS)
A quick-reference cheat sheet for downloading any anime to a Mac using `ani-cli`, combining reusable general templates with the exact *Attack on Titan* (English Dub) commands already used.

---

## 1. Prerequisites
`ani-cli` requires `yt-dlp` and `ffmpeg` to download and merge video streams into clean `.mp4` files. Install them via Homebrew if you haven't already:

```bash
brew install ani-cli yt-dlp ffmpeg
```

---

## 2. Command Formula & Building Blocks
```bash
[ENVIRONMENT VARIABLE] ani-cli [FLAGS] "[ANIME TITLE]"
```

* **Environment Variable (Save Location):**
  `ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>"` saves files directly to the organized library instead of your current terminal directory.
* **Core Program:**
  `ani-cli`
* **Flags:**

| **Flag** | **Description** | **Example** |
|---|---|---|
| **`-d`** | Download instead of streaming in a media player | `-d` |
| **`--dub`** | Fetch the English dub instead of the default sub | `--dub` |
| **`-e`** | Select a single episode or an episode range | `-e 1-25` or `-e 5` |
| **`-q`** | Set the video resolution | `-q 1080p` or `-q 720p` |
| **`-S`** | Auto-select the *nth* search result (skips the prompt) | `-S 1` |

* **Search Query:**
  Wrap the show name in quotes (`"anime title"`) so multi-word titles are read as a single search term.
* **Built-in Help:**
  Run `ani-cli -h` anytime to view all available flags.

---

## 3. General Templates (Use for Any Anime)
Replace `<text>` with your desired values (remove `--dub` if you want subbed):

Store Japanese animation under `library/Anime/<Title>/<Season>/` and Chinese animation (donghua) under `library/Donghua/<Title>/<Season>/`.

### Template A: Download a Specific Episode Range
```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>" ani-cli -d --dub -q <1080p|720p> -e <start>-<end> "<anime title>"
```

### Template B: Interactive Episode Selection (Unknown Episode Count)
Omit `-e` to view the exact episode range first and enter it manually:
```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>" ani-cli -d --dub "<anime title>"
```

### Template C: Auto-Grab an Entire Season (Unknown Episode Count)
Use `1-999` so `ani-cli` downloads every available episode and stops automatically at the end:
```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/<Season>" ani-cli -d --dub -e 1-999 "<anime title>"
```

### Template D: Batch Download Multiple Seasons Back-to-Back
Chain commands with `&&` and use `-S <number>` to skip search prompts:
```bash
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/Season 1" ani-cli -d --dub -S 1 -e 1-999 "<anime title season 1>" && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/<Anime>/Season 2" ani-cli -d --dub -S 1 -e 1-999 "<anime title season 2>"
```
*(Tip: Run `ani-cli --dub "<anime title>"` first to verify the exact `-S` result number before running a long batch.)*

---

## 4. Saved *Attack on Titan* Examples & Episode Reference

### Commands Already Used
* **Interactive Search & Download (Checks total episodes first):**
  ```bash
  ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1" ani-cli -d --dub "attack on titan"
  ```
* **Download Full Season 1 (Episodes 1–25):**
  ```bash
  ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1" ani-cli -d --dub -e 1-25 "attack on titan"
  ```
* **Auto-Grab Full Season Without Knowing Episode Count:**
  ```bash
  ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1" ani-cli -d --dub -e 1-100 "attack on titan"
  ```
* **Batch Download Season 1 & Season 2 into Subfolders:**
  ```bash
  ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 1" ani-cli -d --dub -S 1 -e 1-25 "attack on titan" && \
  ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 2" ani-cli -d --dub -S 1 -e 1-12 "attack on titan season 2"
  ```

### Episode Count Breakdown
*Attack on Titan* totals **89 episodes** (or **94** if the final two specials are split into standard TV episodes). On `ani-cli`, each part usually appears as its own search entry starting at Episode 1:

| **Season / Part** | **Episode Count (`-e` range)** | **Overall Episode Numbers** |
|---|---|---|
| **Season 1** | `1-25` (25 episodes) | 1 – 25 |
| **Season 2** | `1-12` (12 episodes) | 26 – 37 |
| **Season 3 (Part 1)** | `1-12` (12 episodes) | 38 – 49 |
| **Season 3 (Part 2)** | `1-10` (10 episodes) | 50 – 59 |
| **Season 4 / Final Season (Part 1)** | `1-16` (16 episodes) | 60 – 75 |
| **Season 4 / Final Season (Part 2)** | `1-12` (12 episodes) | 76 – 87 |
| **The Final Chapters (Specials 1 & 2)** | `1-2` *(or `1-7`)* | 88 – 89 *(or 88 – 94)* |

---

## 5. Troubleshooting: `.vtt` Files and Video Fragments
* **Why `.ts`, `.m4s`, or `.part` files appear:** Video streams are downloaded in small chunks and merged into a single `.mp4` at the end by `ffmpeg`. Leftover fragments mean the download is still running or was interrupted.
* **Why `.vtt` files appear:** These are external WebVTT subtitle tracks downloaded with the stream.
* **How to fix & clean up:**
  1. Re-run the exact same command to resume an interrupted download and automatically stitch the fragments into an `.mp4`.
  2. Once your `.mp4` files are ready, remove leftover temp/subtitle files with:
     ```bash
     rm ~/Downloads/ANIME-BANK/library/<Anime>/<Season>/*.part ~/Downloads/ANIME-BANK/library/<Anime>/<Season>/*.ytdl ~/Downloads/ANIME-BANK/library/<Anime>/<Season>/*.vtt
     ```

---

```bash

ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 2" ani-cli -d --dub -S 3 -e 1-12 "attack on titan" && \
sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 1" ani-cli -d --dub -S 4 -e 1-12 "attack on titan" && \
sleep 45 && \
ANI_CLI_DOWNLOAD_DIR="$HOME/Downloads/ANIME-BANK/library/Attack on Titan/Season 3 Part 2" ani-cli -d --dub -S 5 -e 1-10 "attack on titan"

```