# Changelog

[简体中文](CHANGELOG.md) | English | [日本語](CHANGELOG_JA.md) | [한국어](CHANGELOG_KO.md) · [Back to README](README_EN.md)

This index summarizes each Tressform release. Click any version title to view its full release notes and archived comparisons.

---

## [V0.4](changelog/v0.4_EN.md) (2026-12-28)

- **Three-Stage Visual Review & Targeted Rework ([visual-review.md](references/visual-review.md))**: Adds mandatory multi-angle visual review across base volume, assembled layers, and final delivery—choosing targeted edits, re-grouping, or local rebuilds based on visible issues and re-shooting matched full-layer angles afterward.
- **Stronger Artistic Review ([artistic-review.md](references/artistic-review.md))**: Reads the clean full-layer clay model independently before checking the reference; adds explicit checks for sculptural improvement headroom and net-visible-gain validation on trial copies.
- **Automated Occlusion Analysis & Isolation Tooling (`render_views.py --review` · [visual_review.py](scripts/visual_review.py))**: Read-only scene snapshots output full clay, part-ID color renders, automatic foreground occluder detection (`--watch` / `--candidates`), grouped temporary hiding (`--lift`), and a local `review.html` viewer plus `review.json` logs.
- **Major-Change Visual Approval & Multi-View A/B/C Comparisons ([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: Clearly separates routine fixes from major design changes requiring visual approval on trial copies; expands offline comparisons to 2 or 3 options across multiple views with per-view zoom regions, and improves handling of complex layered character hairstyles.

👉 Full release notes: [changelog/v0.4_EN.md](changelog/v0.4_EN.md) ｜ V0.4 comparisons: [README_EN.md](README_EN.md#showcase)

---

## [V0.3](changelog/v0.3_EN.md) (2026-12-24)

- **Primary Hair Flow Across All Major Regions ([flow.md](references/flow.md))**: Extends coarse flow planning from unseen regions to every major hair zone, dramatically improving side, top, and back-view structure and cleanliness.
- **Hair Strand Shaping Guide & 8 Visual Reference Studies ([strand-design.md](references/strand-design.md) · [strand-guide.html](assets/strand-guide.html))**: Addresses a core bottleneck for weaker models—not that they can't build good strands, but that they don't know what good strands look like—with 8 clay/control-cage studies and an offline interactive viewer.
- **Single-Strand / Local Experiments & Hybrid Workflows**: Adds a dedicated entry mode for single-strand or local experiments, supports mixing direct vertex placement, procedural scripts, surface tools, and manual sculpting, and introduces the `/tref` shorthand.
- **Real-World DeepSeek Improvements**: On DeepSeek V4.1 Flash-1214 (Max reasoning), V0.3 delivers much cleaner, more faithful structure while cutting single-run build time from 44m 47s down to 20m 34s.

👉 Full release notes & V0.2 vs. V0.3 comparisons (including DeepSeek benchmarks): [changelog/v0.3_EN.md](changelog/v0.3_EN.md)

---

## [V0.2](changelog/v0.2_EN.md) (2026-12-21)

- **Pre-Modeling Reference Analysis & Visual Grouping ([visual-analysis.md](references/visual-analysis.md))**: Added a standalone reference analysis mode with three-scale inspection, T-junction occlusion cues, and the "preserve the look, revise the plan" workflow.
- **Decoupled Mesh Fork vs. Visible Opening**: Separated ridge divergence, base-mesh fork row, and reference-view gap opening, while allowing silhouette-defining wisps to be modeled explicitly.
- **Visual A/B Choice & Offline Comparison Tool ([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: Added dashed-path / matched-clay visual choice prompts and a zero-dependency local HTML viewer.
- **Cross-Model Robustness**: Significant quality jumps across GPT-6.3 Astra, Gemini-4 Neon, and Gemini Helium (Extra High).

👉 Full release notes & V0.1 vs. V0.2 cross-model comparisons: [changelog/v0.2_EN.md](changelog/v0.2_EN.md)

---

## [V0.1](changelog/v0.1_EN.md) (2026-12-19)

- Initial release of the Tressform Blender Agent Skill, establishing the full **A–G** continuous thin-sheet stylized hair modeling and diagnostic workflow.
- Shipped zero-dependency read-only background inspection scripts and established the dual-license structure (`LICENSE` for Skill materials, `GPL-3.0-or-later` for Python scripts).

👉 Full release notes: [changelog/v0.1_EN.md](changelog/v0.1_EN.md)
