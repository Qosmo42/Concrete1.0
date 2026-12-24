---
name: blender-puffy-icons
description: Produce original, procedural animated 3D "puffy soft-clay" icons from a short spec.json using headless Blender 5.1+ & FFmpeg — 4K ProRes 4444 alpha, 7.2 s seamless loops, auto-QC, and optional commercial stock CSV — ready for UI/UX, web & app products, motion graphics, video content, presentations, and stock licensing. Use when asked to create, revise, or batch animated 3D puffy/clay icons.
---

# Blender Puffy Icons

You write **one `spec.json` per icon**. Never write Blender code per icon: all geometry,
material, lighting, camera, motion, render, encode, QC and optional metadata CSV are handled by the scripts.

## Commands (run from the project root; each prints ONE JSON line)

```
S=.agents/skills/blender-puffy-icons/scripts/pipeline.py
python $S doctor                     # verify Blender, FFmpeg (prores_ks) & Python deps
python $S preview icons/<id>         # ~10-20 s -> preview/contact_sheet.png + metrics.json
python $S motion  icons/<id>         # ~25-35 s -> preview/motion.mp4 (low-res, for the USER to judge timing)
python $S final   icons/<id>         # 3-5 min  -> exports/<id>_4k_alpha.mov + QC + optional CSV
python $S still   icons/<id> --engine cycles --frame 19   # calibration only
python $S encode|qc|csv icons/<id>   # re-run a single stage
```

## Workflow per icon

0. **Originality & diversity check.** Read `references/portfolio.md`. Pick a distinct concept
   that differs from existing icons in at least 3 of 4 attributes (niche, silhouette, main
   color, motion story). After approval/QC PASS, append a row there.
1. **Decide the motion story first.** Ask: what does this object DO? (lock locks/unlocks,
   bell rings, gamepad presses buttons, hourglass flips, box opens). Use a `recipe` if
   one exists; otherwise write `keys` with anticipation, action, overshoot and settle.
   Periodic archetypes (`float`, `pulse`...) are for idle or secondary motion only. **Never
   make a mechanical object just pulse or float.**
2. Create `icons/<NN>_<name>/spec.json`. Copy the closest existing spec and modify it.
   Read `references/spec_reference.md` for primitives, motion and rules, and
   `references/puffy_style_guide.md` for construction and motion design.
   **Base every shape on its real-world silhouette** — never stack extra collars, badges,
   plates or stickers where the real object is smooth or organic, and keep technical
   products faithful to real-world proportions and finishes (never sci-fi/robotic).
   Add visible joints only where real mechanical parts meet, and compute exact edge
   clearance for cords/hinges/swinging parts so they never clip through the parent body.
3. `preview`. Read the JSON first (`margins`, `loop_err`, `warnings`); open
   `contact_sheet.png` (one 1024x512 image: row 1 = 4 key poses chosen with
   `preview_frames`, row 2 = front, side, framing with safe box, on-white) and run the
   **Consistency Audit** from `references/puffy_style_guide.md`:
   - Real-world silhouette & proportions (not bubble/blobby, not sci-fi/robotic).
   - Crisp-soft bevels (`puff` 0.03-0.18 for crafted products) + real product micro-details
     (rims, stepped bases, lock cylinders, carved dimples, holes, grips, clasps) — never
     floating parts, stacked pancake layers, or stubby tubes substituting for real geometry.
   - Zero clipping/penetration across all 4 motion poses (check cords, flaps, hinges, stops).
4. Fix with **small edits** to the spec. Max 3 preview rounds. Then run `motion` and ask
   the user to review `preview/motion.mp4` (shape + timing) before the final 4K render.
5. After user approval: `final`. Open nothing unless it returns `"qc": "FAIL"`; then read
   `icons/<id>/qc/qc_report.json` (and `qc_alpha_sheet.png` only for alpha issues).
6. Give the user `icons/<id>/qc/review.mp4` to watch.
7. Record one line in `training_log.md`. A lesson that applies to every icon goes into
   the preset or the library as a parameter or code (a new recipe, primitive or default),
   not as prose here. A new choreography that works becomes a `RECIPES` entry in `motion_lib.py`.

## Hard rules

- Loop = cycle x loops = 7.2 s @ 30 fps. Default cycle 72 x 3 (idle motion). Story motion
  (open/close, launch, press) uses `"overrides": {"timing": {"cycle_frames": 108, "loops": 2}}`.
  Periodic `period` divides the cycle; `keys` start at 0 and end at the cycle with the same value.
- Generic shapes only: no brand logos or proprietary UI marks; keywords without trademarks.
- 1 hero angle (`iso34`) and 1 signature colorway per icon keeps collections cohesive and avoids duplicate-content flags on commercial platforms.
- Optional stock metadata: natural sentence title <= 70 chars, 25-35 keywords, numeric category (see `references/stock_export_rules.md`).
- Never derive meshes or copy proportions from third-party/CC0 packs — build 100% original procedural specs.
- Missing shape -> add a primitive to `scripts/puffy_lib.py` (once, reusable), never inline.

## Files

- `presets/styles/puffy_soft_clay.json`: camera, lights, material, AgX, EEVEE/Cycles, timing, safe margin
- `scripts/`: `pipeline.py` (entry), `build.py` (Blender), `puffy_lib.py`, `motion_lib.py`,
  `encode_prores.py`, `qc_check.py`, `export_csv.py`
- `references/`: `portfolio.md` (catalog & originality log), `spec_reference.md`, `stock_export_rules.md`, `puffy_style_guide.md`
- Blender path: auto-detected from `BLENDER` env var, `PATH`, or standard Windows/macOS/Linux install paths (Blender 5.1+); `ffmpeg`/`ffprobe` on `PATH`.
