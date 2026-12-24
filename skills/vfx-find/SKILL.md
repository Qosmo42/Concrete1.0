---
name: vfx-find
description: "KyronixStudiosVFX vfx-find for Roblox effects with Blender, Studio, the VFX Vault, text, still images and video references. Find relevant local effects, textures and layer data."
---

## Active KyronixStudiosVFX production workflow

For creation, improvement, reference matching or vault lookup read the package root SKILL.md first and use kit/forge.py. It takes video, images or text, reads the local Obsidian VFX Vault, builds in Blender and exports a client ModuleScript kit. Choose standard, arena or mythic from the reference and brief. The legacy text below is for optional native sketches and library tools only. Production uses the current root instructions in place of any legacy routing or replica confirmation step.



# Find pro compositions

`ROOT` = `<base directory>/../..`; quote it.

```
python3 -I "ROOT/kit/scripts/compose.py" "<description>" [-k 5] [--lines 20] [--size <studs>] [--style <style>]
python3 -I "ROOT/kit/scripts/compose.py" --meshes "<role words>" [--style <style>]   # pro meshes for a role
python3 -I "ROOT/kit/scripts/compose.py" --show <id>          # one effect's full layer table
python3 -I "ROOT/kit/scripts/compose.py" --cut <id> ...       # into Studio's content folder, scripts removed
python3 -I "ROOT/kit/scripts/compose.py" --swap <texture id>  # same-role pro textures
```
The first line says which style register it read from the description (grounded, stylized, anime, cute, scifi;
`--style any` = type only). Report per part: the top ids, their style and estimated size, what their primary element, ground layer, dark partner and flash are (read off the
table), and the frames if `gallery/effects/` has them. These are references for how artists layer an effect; nothing needs to be loaded.
