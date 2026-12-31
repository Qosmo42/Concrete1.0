![Tressform](docs/banner.webp)

# Tressform

[简体中文](README.md) | English | [日本語](README_JA.md) | [한국어](README_KO.md) · [Changelog](CHANGELOG_EN.md)

Tressform is an Agent Skill for analyzing references and creating, continuing, locally refining, or read-only reviewing **stylized continuous thin-sheet hair** in **Blender**. It supports full-head, regional, and single-strand builds (you can also call it using the `/tref` shorthand). Single-view references are currently recommended while multi-view consistency is being improved.

- **Approach**: Model hair with open, single-layer quad sheets of zero visual thickness, keeping the control cage editable and Subdivision Surface unapplied. Model wisps that affect the silhouette or negative space, and leave pure surface strands and shading to textures.
- **Core Capabilities**: Preserve visible reference traits, design unseen angles (such as side and back views), sculpt continuous wide surfaces with coplanar splits, run multi-angle visual reviews for occlusion and transitions, and deliver editable `.blend` files.
- **Not For**: Realistic particle hair or Hair Curves grooming.

**Quick Navigation**: [V0.4 Highlights](#v04-update-highlights) · [V0.4 Showcase](#showcase) · [V0.1 Classic Showcases](#classic-showcases-v01) · [Recommended Models](#recommended-models--reasoning-effort) · [Workflow](#workflow-overview) · [Installation](#requirements--installation) · [Repository Structure](#repository-structure) · [Licensing](#licensing) · [Changelog](CHANGELOG_EN.md)

---

## V0.4 Update Highlights

**V0.4** heavily strengthens **visual review & occlusion auditing** and **artistic review standards**, while also improving modeling quality on complex, multi-layered character hairstyles (past release notes, V0.2 → V0.3 comparisons, and DeepSeek benchmarks have been archived in [CHANGELOG_EN.md](CHANGELOG_EN.md)):

- **Three-Stage Multi-Angle Visual Review & Autonomous Rework ([visual-review.md](references/visual-review.md))**: Adds structured visual review checkpoints across **base forms (B–C)**, **assembled layers (C–D)**, and **final delivery (F)**. Even if technical checks pass, whenever hierarchy, turns, extra layers, or visible seams look wrong, the agent chooses targeted edits, re-grouping, layer merging, or local rebuilds based on visual cause—and re-verifies with matched full-layer renders across adjacent angles.
- **Stronger Artistic Review ([artistic-review.md](references/artistic-review.md))**: Establishes a **"read the unlabeled full-layer clay model independently first, then compare against the reference and approved base"** workflow to prevent confirmation bias. Adds explicit **sculptural improvement checks** and **net-visible-gain validation**—even when silhouettes match and seams are clean, improvements are tested on a copy and judged side by side in full-layer renders at target viewing size before keeping them.
- **Automated Occlusion Analysis & Matched Isolation Review (`render_views.py --review` · [visual_review.py](scripts/visual_review.py))**: Runs purely on read-only scene snapshots to render unlabeled full-layer clay, part-ID colors, automatic foreground occluder detection (`--watch` / `--candidates`), and grouped temporary hiding (`--lift`), outputting a local interactive `review.html` viewer and `review.json` sampling log.
- **Major-Change Visual Approval & Multi-View A/B/C Comparisons ([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: Clearly separates routine fixes (handled autonomously) from major design changes (overturning primary shapes, iconic silhouettes, main flow, layer order, or trading off another key feature—keep baseline A, test B on a copy, show full-layer before/after views and tradeoff angles for explicit user sign-off). The offline comparison page now supports **2 or 3 options (A/B/C)** across **multiple views with independent per-view zoom regions**.
- **Better Handling of Complex Character Hairstyles**: Demonstrated on two intricate *Wuthering Waves* character hairstyles (*Sigrika* and *Hsin*), showing noticeably richer detail, cleaner back-view continuity, and more logical strand flow in V0.4.

> **Past Versions**: I'll also upload the ready-to-use Skill zip for every version to [Releases](https://github.com/Lynays/tressform/releases)—if you ever feel a newer update is a regression for your workflow, you can grab an older version anytime.

---

## Showcase

All examples below were procedurally generated in Blender using this Skill, covering **V0.3 vs. V0.4 comparisons (*Wuthering Waves* Sigrika, *Wuthering Waves* Hsin, and the previous complex updo)**, a **Tressform vs. 3D Diffusion comparison**, **cat-ear twin-bun long hair (with topology)**, **layered long wavy hair**, **layered short hair**, and a **high ponytail (single-view vs. multi-view)** (V0.2 → V0.3 comparisons and DeepSeek benchmarks are archived in [changelog/v0.3_EN.md](changelog/v0.3_EN.md); V0.1 → V0.2 comparisons live in [changelog/v0.2_EN.md](changelog/v0.2_EN.md)):

### 1. V0.4 Comparison: V0.3 vs. V0.4

*All comparisons below were generated with **GPT-6.3 Astra (High)** ｜ Pure clay 6-view renders — V0.3 on the left, V0.4 on the right*

#### ① *Wuthering Waves* — Sigrika · Intricate Twin Bubble Braids & Hood

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![Sigrika - V0.3 Clay](docs/showcase/sigrika-astra-v3-clay.jpg) | ![Sigrika - V0.4 Clay](docs/showcase/sigrika-astra-v4-clay.jpg) |

- **Notes**: **Clear V0.4 win here.** On V0.3, the middle of the back view turns into a stiff, featureless smooth shell, the hood rim feels like rigid stacked plates, and the hood isn't even finished—there's an empty gap left open at the back. V0.4 nails a natural ruffled hood and replaces that flat back shell with lush, multi-layered waves and lively stray wisps flowing naturally out from beneath the hood, with richer detail and far more logical flow overall. The one tiny miss is that V0.3 defined the braids a bit more clearly, though looking at overall hair sculpt and back-view completeness, V0.4 still comes out ahead.

#### ② *Wuthering Waves* — Hsin · Fox-Ear Twin-Bun Long Hair

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![Hsin - V0.3 Clay](docs/showcase/hsin-astra-v3-clay.jpg) | ![Hsin - V0.4 Clay](docs/showcase/hsin-astra-v4-clay.jpg) |

- **Notes**: **Solid V0.4 win.** From the front, both versions are pretty much on par, but rotate to the side and back and the gap is obvious—V0.3's back skull reads like a smooth bald dome with two wide, flat ribbon-like tails hanging beneath the buns. V0.4 gives the back head clear strand grouping and gathering flow, makes the twin buns much fuller and more dimensional, and refines the hanging wavy tails, face-framing wisps, and ear tufts with better detail and cleaner flow.

#### ③ Complex Updo Comparison (Same Single-View Reference)

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![Complex Updo - V0.3 Clay](docs/showcase/updo-hair-astra-v3-retest-clay.jpg) | ![Complex Updo - V0.4 Clay](docs/showcase/updo-hair-astra-v4-clay.jpg) |

- **Notes**: First, why didn't I compare against the older V0.3 render? Honestly, it feels like my GPT-6.3 Astra got nerfed lately—using the exact same V0.3 skill and the exact same reference image, I just couldn't get it to reproduce [the result from the V0.3 changelog](changelog/v0.3_EN.md#updo-comparison) anymore 😭. So to keep things fair, I ran three rounds each on V0.3 and V0.4 with the exact same reference and prompt, had GPT shuffle them for a blind pick, and chose the best run out of three for each version. Back to the comparison: looking purely at first-glance front and three-quarter punch, V0.3 actually has flashier, more dramatic illustration-style strand energy. Look closer, though, and V0.3's back view splits open with several glaring dark gaps between strips, while cluttered side layers muddy the bun silhouette. V0.4 is noticeably more restrained and far closer to a production-ready clean asset—zero dark cracks on the back, silky continuous wide-sheet flow into a crisp, readable side bun—at the trade-off of slightly more restrained front drama and a few stiff little loops on the upper oblique crown.

---

## Classic Showcases (V0.1)

### 2. Braided Low Side Bun: Tressform vs. 3D Diffusion Model (Same Reference)
*Input: Same single front-view reference ｜ Tressform Model: GPT-6.3 Astra (High / XHigh)*

| Reference (Single Front View) |
| :---: |
| ![Braided Low Side Bun - Reference](docs/showcase/braided-side-bun-ref.png) |

| Tressform · Textured (GPT-6.3 Astra High / XHigh) | Tressform · Clay 6-View |
| :---: | :---: |
| ![Tressform Braided Low Side Bun - Textured](docs/showcase/braided-side-bun-astra.jpg) | ![Tressform Braided Low Side Bun - Clay](docs/showcase/braided-side-bun-astra-clay.jpg) |
| **3D Diffusion · Retextured by GPT-6.3 Astra** | **3D Diffusion · Clay 6-View** |
| ![Diffusion Braided Low Side Bun - Retextured by Astra](docs/showcase/braided-side-bun-diffusion-retextured.jpg) | ![Diffusion Braided Low Side Bun - Clay](docs/showcase/braided-side-bun-diffusion-clay.jpg) |

**Key Comparison Takeaways**:
- **Polycount & Topology Efficiency**: In this example, the Tressform hair mesh uses only **4,280 quads**, whereas the 3D diffusion model produces **nearly 5 million triangles**—a difference of orders of magnitude.
- **Structure & Layer Clarity**: Tressform's clay render keeps clean open thin-sheet layering with clear wrap-around flow across the back, distinct braids, side bun, and ribbons. In contrast, the diffusion clay mesh fuses the back and side strands into a solid mass with pinched, intersecting, and noisy strips around the bun and loose strands.
- **Shape Integrity Without Textures**: Even after GPT-6.3 Astra repaints the diffusion model's texture to improve the front look, inspecting the clay or side/back views reveals underlying fused blobs and uneven surfaces. Tressform's silhouette and flow hold up cleanly in pure clay without textures.
- **Editability & Downstream Pipeline**: Tressform delivers an editable continuous quad control cage with unapplied Subsurf—ready for silhouette tweaks, flow-aligned UVs, and rigging—whereas dense diffusion meshes are difficult to edit locally or rig cleanly by layer.

### 3. Cat-Ear Twin-Bun Long Hair (Textured / Clay / Topology)
*Input: Single front-view reference*

| Textured (4-View) | Clay (4-View) |
| :---: | :---: |
| ![Cat-Ear Twin-Bun Long Hair - Textured](docs/showcase/cat-ear-long-hair-textured.jpg) | ![Cat-Ear Twin-Bun Long Hair - Clay](docs/showcase/cat-ear-long-hair-clay.jpg) |

**Topology Showcase (Continuous Open Quad Sheets & Clean Coplanar Forks)**:

![Cat-Ear Twin-Bun Long Hair - Topology](docs/showcase/cat-ear-long-hair-topology.jpg)

### 4. Layered Long Wavy Hair
*Input: Single front view ｜ Model: GPT-6.3 Astra (High / XHigh)*

| Reference (Single Front View) | Result (GPT-6.3 Astra High / XHigh) |
| :---: | :---: |
| ![Layered Long Wavy Hair - Reference](docs/showcase/long-wavy-hair-ref.jpg) | ![Layered Long Wavy Hair](docs/showcase/long-wavy-hair-astra.jpg) |

### 5. Layered Short Hair (Model Comparison)

| Reference (Single Front View) | GPT-6.2 Sol (High) · Single Front View | GPT-6.3 Astra (High / XHigh) · Single Front View |
| :---: | :---: | :---: |
| ![Layered Short Hair - Reference](docs/showcase/short-hair-ref.png) | ![Layered Short Hair - GPT-6.2 Sol](docs/showcase/short-hair-sol.jpg) | ![Layered Short Hair - GPT-6.3 Astra](docs/showcase/short-hair-astra.jpg) |

### 6. High Ponytail (Single-View vs. Multi-View)

> **Note**: Multi-view reference support in the current version is still being refined and will be improved in upcoming updates.

| Single Front View (GPT-6.3 Astra High / XHigh) | Multi-View Reference (Work in Progress) |
| :---: | :---: |
| ![High Ponytail - Single View](docs/showcase/ponytail-single-view-astra.jpg) | ![High Ponytail - Multi-View](docs/showcase/ponytail-multi-view.png) |

---

## Recommended Models & Reasoning Effort

- **Primary Recommendations**: **GPT-6.3 Astra** or **GPT-6.2 Sol** at **High** reasoning effort or above.
  - **Simpler hairstyles** (e.g., standard layered short hair): **GPT-6.2 Sol (High)** reliably completes the clay model; for higher-quality textures, repainting with **GPT-6.3 Astra** is recommended.
  - **Complex hairstyles** (e.g., braids, intricate character hairstyles with headpieces/multiple layers, updos, side buns, high ponytails): **GPT-6.3 Astra (High / XHigh)** is recommended for the strongest visual fidelity, unseen-angle inference, and multi-pass refinement.
- **Gemini Series (Verified Since V0.2)**:
  - **Gemini-4 Neon**: Consistently builds clean layering and shared-sheet forks on complex single-view side-braid references; for dense braids, still check alternating strand crossings and intersections (see V0.1 → V0.2 comparisons in [changelog/v0.2_EN.md](changelog/v0.2_EN.md)).
  - **Gemini Helium (Extra High)**: Benefits noticeably from the upgraded reference analysis and dynamic grouping workflow, achieving much cleaner overall volume, layering, and back wrap-around.
- **DeepSeek Series (Optimized Since V0.3)**:
  - **DeepSeek V4.1 Flash-1214 (Max reasoning)**: V0.3 delivered a clear leap over V0.2 in structural logic and fidelity without tangling strands into one clump. In the single-run braided side bun test, it finished in **20m 34s** at roughly **3–4 RMB** in API cost (see comparisons & timing screenshots in [changelog/v0.3_EN.md](changelog/v0.3_EN.md); single-case measurement only—cost and time will vary by hairstyle). That said, I still think DeepSeek's output needs some manual touch-up afterward—if you already know how to model and don't have a paid AI subscription, DeepSeek can be a pretty solid option.
- **Claude Models**: Not tested yet (out of concern for account bans).

---

## Workflow Overview

Choose **Reference analysis** for an image-only study, **New build or approved redo**, **Single-strand or local shaping experiment**, **Continue**, **Local refinement**, or **Read-only review and comparison**. Full builds follow stages **A–G**: start with visual grouping on the reference, and run multi-angle [visual reviews](references/visual-review.md) at the base-form, post-assembly, and final checkpoints to decide when to refine, re-group, or locally rebuild.

Routine fixes are handled autonomously; when key reading ambiguities or **major design changes** arise (overturning primary shapes, iconic silhouettes, main flow, layer order, or trading off another feature), the agent preserves baseline A, tests B on a copy, and presents matched full-layer before/after renders and tradeoff angles via [visual choice](references/choice.md). The [offline comparison tool](scripts/compare_options.py) supports **2 or 3 options (A/B/C)**, multi-view layouts, and per-view synchronized zoom using only the Python 3.9+ standard library or Blender's bundled Python.

| Stage | Focus | Reference |
| :---: | --- | --- |
| **A** | **Reading & Visual Grouping**: Trace both edges of a lock through turns and occlusions; separate visible features, inferred continuations, and free-design zones | [plan.md](references/plan.md) · [visual-analysis.md](references/visual-analysis.md) |
| **B** | **Volume & Primary Flow**: Establish origin, turns, volume, and destination across all major hair zones with coarse forms, and lock reproducible reference cameras | [envelope.md](references/envelope.md) · [flow.md](references/flow.md) |
| **C** | **Primary Wide Sheets**: Design width, cross-section, twist, and depth from both strand edges; trace full paths across wraps, merges, and layer changes | [surface.md](references/surface.md) · [structure.md](references/structure.md) · [strand-design.md](references/strand-design.md) |
| **D** | **Internal Shaping & Layering**: Adjust ridges and overlaps; verify mesh forks vs. reference-view openings, and run full-layer occlusion checks after assembly | [deformation.md](references/deformation.md) · [layers.md](references/layers.md) · [Fork comparison](references/examples.md#overlap) |
| **E** | **Technical Verification**: Inspect clay renders, specular ribbons, topology, intersections, cross-sections, and unintended repetition/mirroring | [diagnosis.md](references/diagnosis.md) · [repetition.md](references/repetition.md) |
| **F** | **Artistic Review**: Read the full unlabeled clay model independently first, then compare against the reference and approved base; check sculptural improvement headroom and decide by net visible gain | [artistic-review.md](references/artistic-review.md) · [visual-review.md](references/visual-review.md) |
| **G** | **Materials & Delivery**: Verify user sign-off on any major changes, then complete flow-aligned UVs, textures, neutral-gray solid viewport display, and reopen-file verification | [delivery.md](references/delivery.md) |

Read-only background inspection scripts (never saving over your `.blend` file) render orthographic clay/silhouette/gloss/part-ID views, **`--review` automated occlusion detection and grouped isolation (`visual_review.py`)**, control-edge overlays, per-strand intersection studies, and cross-section SVGs. See [evidence.md](references/evidence.md), [visual-review.md](references/visual-review.md), and [trace.md](references/trace.md).

---

## Requirements & Installation

### Requirements
- Local **Blender** installation (invoked in background CLI mode).
- **Zero third-party Python dependencies**: All scripts use Blender's bundled Python (`bpy`, `bmesh`, `mathutils`, `numpy`) and the standard library.
- Cross-platform support for **Windows (PowerShell)**, **macOS (zsh)**, and **Linux (Bash)**. If `blender` is not on `PATH`, set `BLENDER_BIN` to the absolute path of the Blender executable.

### Installation

#### Option 1: Let Your Agent Install It (Recommended)

Paste the following prompt into **Claude Code, Codex, Antigravity (Agy), Cursor, DSH**, or any compatible Agent harness:

```text
Please install the Tressform skill for me:
1. Clone https://github.com/Lynays/tressform.git into the appropriate skills directory for this agent harness, keeping the folder name `tressform` (so `tressform/SKILL.md` exists along with `references/`, `assets/`, `scripts/`, and `agents/`).
2. Verify that Blender is installed locally (`blender --version`; if it is not on PATH, locate the Blender executable and tell me what to set for `BLENDER_BIN`).
3. Confirm that the skill is loaded and ready, then report the install path and detected Blender version.
```

#### Option 2: Download the Skill Zip from Releases (No Git Required)

Visit the [Releases page](https://github.com/Lynays/tressform/releases) and download `tressform-vX.X-skill.zip` for the version you want (e.g., `tressform-v0.4-skill.zip`, or any older release). Unzip it and drop the `tressform/` folder directly into your agent's skills directory listed below.

#### Option 3: Manual Git Clone

Clone this repository into your agent's skills directory as `tressform`:

```bash
# Example: shared Agent Skills directory
git clone https://github.com/Lynays/tressform.git ~/.agents/skills/tressform
```

Common global skills paths by harness:
- **Shared / Cross-Agent**: `~/.agents/skills/tressform`
- **Claude Code**: `~/.claude/skills/tressform`
- **Codex**: `~/.codex/skills/tressform`
- **Antigravity (Agy)**: `~/.gemini/antigravity/skills/tressform`
- **Cursor**: `~/.cursor/skills/tressform`

### Usage Examples

*(You can use `/tref` in place of `$tressform` as a chat shorthand.)*

**Full Build (Recommended)**:

```text
Use $tressform to build an editable hairstyle in Blender from the attached reference. Inspect hair flow, occlusion, and transitions with multi-angle clay renders, fix issues proactively, show visual comparisons for key ambiguities or major design changes, verify the result, and deliver a .blend file.
```

**Single-Strand / Local Experiment**:

```text
Use $tressform to build just a single bang strand: fuller at the top, flipping toward the side near the bottom, with the tip kicking outward. Keep the mesh editable and show me front, three-quarter, and right-side clay renders.
```

**Pre-Modeling Reference Analysis Only**:

```text
Use $tressform to analyze the strand grouping, coplanar forks, and independent layers in this reference image first, and highlight any ambiguous areas for me to confirm before starting Blender.
```

---

## Repository Structure

```text
tressform/
├── SKILL.md              # Skill entry point and A–G workflow overview
├── CHANGELOG_EN.md       # Release overview & index (available in ZH / EN / JA / KO)
├── changelog/            # Per-version release notes & archived comparisons (v0.1 / v0.2 / v0.3 / v0.4)
├── agents/openai.yaml    # Display name and default trigger prompt
├── references/           # Stage guides, multi-angle visual review (visual-review.md), artistic review, flow & strand shaping
├── assets/               # 8 strand-shaping visual studies, offline viewer (strand-guide.html) & diagnostic figures
├── scripts/              # Blender modeling, rendering, occlusion review (visual_review.py) & 3-option multi-view comparison (GPL-3.0-or-later)
├── docs/showcase/        # Showcase renders and version comparison figures for README & Changelog
├── LICENSE               # License for Skill materials
└── scripts/COPYING       # Full GNU GPL v3 text
```

---

## Licensing

This repository uses a **dual-license structure**:

- **Skill Materials** (`SKILL.md`, `agents/`, `references/`, `assets/`, `docs/`, `changelog/`, and other original materials without a separate notice): Governed by [LICENSE](LICENSE) (the Chinese terms govern). Individuals and studios may freely use the Skill to learn, create, and deliver commercial work and commissions without restriction on their output. Selling access to the Skill, bundling/integrating it into other projects, or offering it as a hosted service requires prior written permission (please contact the maintainer via GitHub Issues).
- **Python Scripts & GPL Code Examples** (`scripts/` and code blocks marked `SPDX-License-Identifier: GPL-3.0-or-later`): Separately licensed under **GPL-3.0-or-later**. See [scripts/COPYING](scripts/COPYING) for full terms.
