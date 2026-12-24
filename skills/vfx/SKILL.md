---
name: vfx
description: "KyronixStudiosVFX vfx for Roblox effects with Blender, Studio, the VFX Vault, text, still images and video references. Route new effects, research and refinement."
---

## Active KyronixStudiosVFX production workflow

For creation, improvement, reference matching or vault lookup read the package root SKILL.md first and use kit/forge.py. It takes video, images or text, reads the local Obsidian VFX Vault, builds in Blender and exports a client ModuleScript kit. Choose standard, arena or mythic from the reference and brief. The legacy text below is for optional native sketches and library tools only. Production uses the current root instructions in place of any legacy routing or replica confirmation step.



# Roblox VFX (router)

`ROOT` = two folders above this skill's base directory (`${CLAUDE_PLUGIN_ROOT}`); quote it (spaces).

The legacy KyronixStudiosVFX sketch kit is a thin, optional kit (`ROOT/START.md`): an effect clock with an exact freeze and a
posable R15 dummy, textures drawn in code, a short texture list and pro effects as read-only references. The
design is the builder's own, except in replicate mode, where the reference is the target.

| Request | Skill |
|---|---|
| make / build / remake an effect | `vfx-make` |
| `/vfx replicate <reference path or description>`, or "copy / match / replicate this" with a reference | `vfx-replicate`, experimental (closeness to the reference is the goal; costs several normal runs, warns first) |
| "how do pros make X", find examples | `vfx-find` (`kit/scripts/compose.py "<description>"`, read-only) |
| a downloaded pack: is it safe, add it | `vfx-study-pack` |
| the user gives their opinion of an effect | `vfx-feedback` |
