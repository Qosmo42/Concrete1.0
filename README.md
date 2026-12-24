<div align="center">

# Blender Puffy Icons

**An AI Agent Skill + Self-Contained Headless Blender 5.1 & FFmpeg Pipeline for Original Procedural 3D Animated Soft-Clay Icons**

[![Blender 5.1+](https://img.shields.io/badge/Blender-5.1%2B-E87D0D?style=flat-square&logo=blender&logoColor=white)](https://www.blender.org/download/)
[![FFmpeg ProRes 4444](https://img.shields.io/badge/FFmpeg-ProRes%204444%20Alpha-007808?style=flat-square&logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![100% Procedural](https://img.shields.io/badge/Output-100%25%20Procedural%203D-4F46E5?style=flat-square)](#key-features)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)

<br/>

![Blender Puffy Icons — 20 Procedural 3D Soft-Clay Icons Showcase](assets/showcase/banner_github.png)

*All 20 icons above were generated procedurally from compact declarative `spec.json` files using headless Blender 5.1 — zero Blender addons, zero generative-AI pixel artifacts, seamless 7.2 s loops with straight transparent alpha.*

</div>

---

## Overview

**Blender Puffy Icons** is both a reusable **AI Agent Skill** (`.agents/skills/blender-puffy-icons/`) and a **production-ready headless Blender + FFmpeg pipeline**.

Instead of asking an LLM to write fragile `bpy` scripts from scratch for every icon—or relying on AI video generators that struggle with loop continuity and clean alpha channels—the agent authors a short, readable **`spec.json` (~50–100 lines)**. The pipeline then builds the 3D soft-clay geometry, studio lighting, AgX color pipeline, functional keyframe choreography, auto-framing, 4K alpha encoding, and automated pixel-level QC entirely headlessly.

### Built For
- **UI/UX & Product Design** — animated 3D icons for landing pages, onboarding flows, apps, and dashboards.
- **Motion Graphics & Video Content** — drop-in 4K transparent `.mov` overlays for YouTube, reels, explainers, and broadcast edits.
- **Presentations & Pitch Decks** — tactile studio-lit 3D visuals with clean alpha on light or dark slides.
- **Commercial Licensing & Microstock** — 100% original procedural CGI with automated technical QC and optional bulk metadata CSV export.

---

## Key Features

- **Zero Blender Addons Required** — runs directly on stock `blender -b --factory-startup` (Windows, macOS, Linux) with cross-platform auto-detection and a built-in `doctor` environment check.
- **11 Procedural Soft-Clay Primitives (`puffy_lib.py`)** — `rounded_box` (superellipsoid puff + carved `dimples`), hollow `lathe` (with distinct inner cavity materials), true hollow `stadium` pill tracks, curved 3D `leaf`, `profile` (custom 2D splines with real beveled `holes`), `stroke` (with `depth_scale`), `arch`, `disc`, `pill`, `torus`, and `blob`.
- **20 Functional Animation Recipes (`motion_lib.py`)** — objects perform what they actually do (padlocks unlock, bells swing with lagging clappers, compasses seek North, gamepads steer & press ABXY combos, wallets fan banknotes, boxes unbox) with anticipation, overshoot, bounce, and exact loop closure (`loop_err == 0`).
- **Fast 4K ProRes 4444 Alpha Pipeline** — renders tight `crop_to_border` regions in 16-bit RGBA, pads back to `3840×2160` via FFmpeg, and encodes Apple ProRes 4444 (`yuva444p12le`) in **~3.5–4 min per icon** on a consumer laptop GPU (RTX 2050).
- **Automated Visual & Technical QC (`qc_check.py`)** — checks codec/pixel format, resolution, 30 fps timing, safe framing margins (`>= 15%`), alpha fringe halos, and seamless loop seam continuity, plus outputs a `review.mp4` check clip.
- **Iterative Skill Memory (`training_log.md`)** — ships with a locked 6-Point Pre-Approval Consistency Audit distilled from real visual reviews across all 20 examples.

---

## Architecture & Workflow

```text
  1. Concept & Diversity Check   (references/portfolio.md)
               │
               ▼
  2. Author icons/<id>/spec.json (~50–100 lines declarative JSON)
               │
               ▼
  3. pipeline.py preview         (~15–30s → 1024×512 multi-angle contact_sheet.png)
               │  └── Run 6-Point Consistency Audit (silhouette, bevels, zero clipping)
               ▼
  4. pipeline.py motion          (~30–40s → 540p preview/motion.mp4 for timing review)
               │
               ▼
  5. pipeline.py final           (~3.5–4m → 4K ProRes 4444 Alpha .mov)
               ├── Headless Blender 4K cropped 16-bit RGBA render
               ├── FFmpeg RGBA pad to 3840×2160 + ProRes 4444 (7.2s seamless loop)
               ├── Automated QC (margins, alpha fringe, seam diff, review.mp4)
               └── Optional stock metadata export (exports/adobe_stock_metadata.csv)
```

---

## Quick Start

### 1. Prerequisites
Install three standard free tools (no Blender plugins required):
- **Blender 5.1+** — [blender.org/download](https://www.blender.org/download/)
- **FFmpeg** (with `prores_ks` encoder) — `ffmpeg` and `ffprobe` on `PATH`
- **Python 3.10+**

### 2. Clone & Install Dependencies

```bash
git clone https://github.com/bagaspng/blender-puffy-icons-skill.git
cd blender-puffy-icons-skill
pip install -r requirements.txt
```

### 3. Verify Environment (`doctor`)

```bash
python .agents/skills/blender-puffy-icons/scripts/pipeline.py doctor
```

Expected JSON output (`"ok": true`):

```json
{
  "ok": true,
  "checks": {
    "blender": { "path": "...", "version": "Blender 5.1.2" },
    "ffmpeg": "...",
    "ffprobe": "...",
    "prores_ks": true,
    "python_pkgs": { "PIL": true, "cv2": true, "numpy": true }
  },
  "errors": []
}
```

> **Custom Blender path?** Set the `BLENDER` environment variable if Blender is installed in a non-standard location:
> - **Windows PowerShell:** `$env:BLENDER = "C:\Path\To\blender.exe"`
> - **macOS / Linux:** `export BLENDER="/path/to/blender"`

### 4. Render Any Included Icon

```bash
# 1. Fast multi-angle contact sheet (~15–30s)
python .agents/skills/blender-puffy-icons/scripts/pipeline.py preview icons/20_game_controller

# 2. Animated 540p MP4 preview (~30–40s)
python .agents/skills/blender-puffy-icons/scripts/pipeline.py motion icons/20_game_controller

# 3. Full 4K ProRes 4444 transparent master + Auto-QC (~3.5–4 min)
python .agents/skills/blender-puffy-icons/scripts/pipeline.py final icons/20_game_controller
```

Final masters are written to `exports/<id>_4k_alpha.mov` (ignored by Git to keep the repository lightweight).

---

## Using as an AI Agent Skill

| Agent / Tool | How to Use |
|---|---|
| **Antigravity** | Open this repository as your workspace — `.agents/skills/blender-puffy-icons/SKILL.md` is auto-discovered automatically. |
| **Claude Code / Cursor / Codex** | Copy `.agents/skills/blender-puffy-icons/` into your agent's skills directory, or prompt the agent to read `.agents/skills/blender-puffy-icons/SKILL.md` first. |

**Example prompt:**
> *"Using the `blender-puffy-icons` skill, design 3 original animated 3D soft-clay icons (hourglass timer, shopping cart, and art palette). Render `preview` and `motion` first and show me the contact sheets before running 4K `final`."*

---

## Included 20 Example Icons

Every icon under `icons/` includes its full declarative `spec.json`, multi-angle `preview/contact_sheet.png`, and animated `preview/motion.mp4`.

| # | Icon ID | Motion Recipe | Niche | Files |
|---|---|---|---|---|
| 01 | `01_security_padlock` | `padlock_unlock` | Security & Privacy | [spec](icons/01_security_padlock/spec.json) · [sheet](icons/01_security_padlock/preview/contact_sheet.png) · [motion](icons/01_security_padlock/preview/motion.mp4) |
| 02 | `02_notification_bell` | `bell_ring` | Alerts & UI | [spec](icons/02_notification_bell/spec.json) · [sheet](icons/02_notification_bell/preview/contact_sheet.png) · [motion](icons/02_notification_bell/preview/motion.mp4) |
| 03 | `03_trophy_win` | `trophy_win` | Achievement & Awards | [spec](icons/03_trophy_win/spec.json) · [sheet](icons/03_trophy_win/preview/contact_sheet.png) · [motion](icons/03_trophy_win/preview/motion.mp4) |
| 04 | `04_piggy_bank_coin` | `piggy_coin` | Savings & Finance | [spec](icons/04_piggy_bank_coin/spec.json) · [sheet](icons/04_piggy_bank_coin/preview/contact_sheet.png) · [motion](icons/04_piggy_bank_coin/preview/motion.mp4) |
| 05 | `05_battery_charging` | `battery_charge` | Energy & Tech | [spec](icons/05_battery_charging/spec.json) · [sheet](icons/05_battery_charging/preview/contact_sheet.png) · [motion](icons/05_battery_charging/preview/motion.mp4) |
| 06 | `06_compass_navigate` | `compass_seek` | Navigation & Travel | [spec](icons/06_compass_navigate/spec.json) · [sheet](icons/06_compass_navigate/preview/contact_sheet.png) · [motion](icons/06_compass_navigate/preview/motion.mp4) |
| 07 | `07_megaphone_announce` | `megaphone_blast` | Marketing & Broadcast | [spec](icons/07_megaphone_announce/spec.json) · [sheet](icons/07_megaphone_announce/preview/contact_sheet.png) · [motion](icons/07_megaphone_announce/preview/motion.mp4) |
| 08 | `08_toggle_switch` | `toggle_flip` | Settings & UI Controls | [spec](icons/08_toggle_switch/spec.json) · [sheet](icons/08_toggle_switch/preview/contact_sheet.png) · [motion](icons/08_toggle_switch/preview/motion.mp4) |
| 09 | `09_plant_sprout` | `plant_grow` | Growth & Sustainability | [spec](icons/09_plant_sprout/spec.json) · [sheet](icons/09_plant_sprout/preview/contact_sheet.png) · [motion](icons/09_plant_sprout/preview/motion.mp4) |
| 10 | `10_coffee_mug_stir` | `mug_stir` | Lifestyle & Food | [spec](icons/10_coffee_mug_stir/spec.json) · [sheet](icons/10_coffee_mug_stir/preview/contact_sheet.png) · [motion](icons/10_coffee_mug_stir/preview/motion.mp4) |
| 11 | `11_dice_roll` | `dice_toss` | Gaming & Chance | [spec](icons/11_dice_roll/spec.json) · [sheet](icons/11_dice_roll/preview/contact_sheet.png) · [motion](icons/11_dice_roll/preview/motion.mp4) |
| 12 | `12_headphones_beat` | `headphones_groove` | Music & Audio | [spec](icons/12_headphones_beat/spec.json) · [sheet](icons/12_headphones_beat/preview/contact_sheet.png) · [motion](icons/12_headphones_beat/preview/motion.mp4) |
| 13 | `13_dumbbell_press` | `dumbbell_press` | Fitness & Wellness | [spec](icons/13_dumbbell_press/spec.json) · [sheet](icons/13_dumbbell_press/preview/contact_sheet.png) · [motion](icons/13_dumbbell_press/preview/motion.mp4) |
| 14 | `14_key_turn` | `key_turn` | Access & Real Estate | [spec](icons/14_key_turn/spec.json) · [sheet](icons/14_key_turn/preview/contact_sheet.png) · [motion](icons/14_key_turn/preview/motion.mp4) |
| 15 | `15_podcast_mic` | `mic_broadcast` | Podcast & Creator | [spec](icons/15_podcast_mic/spec.json) · [sheet](icons/15_podcast_mic/preview/contact_sheet.png) · [motion](icons/15_podcast_mic/preview/motion.mp4) |
| 16 | `16_wallet_cash` | `wallet_pay` | Payments & Fintech | [spec](icons/16_wallet_cash/spec.json) · [sheet](icons/16_wallet_cash/preview/contact_sheet.png) · [motion](icons/16_wallet_cash/preview/motion.mp4) |
| 17 | `17_graduation_cap` | `grad_toss` | Education & Learning | [spec](icons/17_graduation_cap/spec.json) · [sheet](icons/17_graduation_cap/preview/contact_sheet.png) · [motion](icons/17_graduation_cap/preview/motion.mp4) |
| 18 | `18_microscope_lab` | `microscope_focus` | Science & Medical | [spec](icons/18_microscope_lab/spec.json) · [sheet](icons/18_microscope_lab/preview/contact_sheet.png) · [motion](icons/18_microscope_lab/preview/motion.mp4) |
| 19 | `19_delivery_box` | `parcel_unbox` | E-Commerce & Logistics | [spec](icons/19_delivery_box/spec.json) · [sheet](icons/19_delivery_box/preview/contact_sheet.png) · [motion](icons/19_delivery_box/preview/motion.mp4) |
| 20 | `20_game_controller` | `controller_play` | Gaming & Entertainment | [spec](icons/20_game_controller/spec.json) · [sheet](icons/20_game_controller/preview/contact_sheet.png) · [motion](icons/20_game_controller/preview/motion.mp4) |

---

## Repository Structure

```text
blender-puffy-icons-skill/
├── .agents/skills/blender-puffy-icons/
│   ├── SKILL.md                          # AI agent workflow & hard quality rules
│   ├── presets/styles/
│   │   └── puffy_soft_clay.json          # AgX, studio lights, clay shader, camera & timing
│   ├── references/
│   │   ├── portfolio.md                  # Catalog & originality/diversity register
│   │   ├── puffy_style_guide.md          # Construction rules & 6-point consistency audit
│   │   ├── spec_reference.md             # Declarative JSON schema, primitives & recipes
│   │   └── stock_export_rules.md         # 4K alpha master standard & optional stock CSV
│   └── scripts/
│       ├── pipeline.py                   # CLI entry point (doctor/preview/motion/final)
│       ├── build.py                      # Headless Blender scene builder & auto-framer
│       ├── puffy_lib.py                  # 11 procedural clay 3D geometry primitives
│       ├── motion_lib.py                 # 20 functional animation recipes & easing curves
│       ├── encode_prores.py              # FFmpeg RGBA pad + ProRes 4444 alpha encoder
│       ├── qc_check.py                   # Automated pixel/alpha/margin/seam verification
│       └── export_csv.py                 # Optional commercial stock CSV metadata exporter
├── assets/showcase/
│   ├── banner_github.png                 # 20-icon light-theme showcase banner
│   ├── threads_01_cover.png              # 4:5 light-theme 20-icon cover card
│   ├── threads_02_collage.mp4            # 4:5 light-theme live 20-icon animated collage
│   └── threads_03_github_cta.png         # 4:5 workflow & quick-start summary card
├── exports/
│   └── adobe_stock_metadata.csv          # Optional sample bulk-upload metadata CSV
├── icons/
│   └── 01_security_padlock/ ... 20_game_controller/
│       ├── spec.json
│       └── preview/{contact_sheet.png, motion.mp4}
├── training_log.md                       # Iterative skill evolution & visual audit log
├── requirements.txt
├── LICENSE
└── README.md
```

---

## Commercial Use & Originality Note

- The pipeline scripts, skill instructions, and example specs are released under the **MIT License**.
- Because every render is mathematically constructed in Blender (`bpy`), outputs are **100% procedural 3D CGI**—ideal for commercial client projects, SaaS apps, video packs, and stock marketplaces.
- If you plan to submit assets to stock marketplaces (such as Adobe Stock, Pond5, or Motion Array), **create your own original icon concepts** rather than re-uploading the sample specs from this repository so your portfolio passes duplicate-content review.

---

## License

MIT — see [`LICENSE`](LICENSE).
