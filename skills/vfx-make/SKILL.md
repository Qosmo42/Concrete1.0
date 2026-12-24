---
name: vfx-make
description: "KyronixStudiosVFX vfx-make for Roblox effects with Blender, Studio, the VFX Vault, text, still images and video references. Create custom effects, spells and finishers."
---

## Active KyronixStudiosVFX production workflow

For creation, improvement, reference matching or vault lookup read the package root SKILL.md first and use kit/forge.py. It takes video, images or text, reads the local Obsidian VFX Vault, builds in Blender and exports a client ModuleScript kit. Choose standard, arena or mythic from the reference and brief. The legacy text below is for optional native sketches and library tools only. Production uses the current root instructions in place of any legacy routing or replica confirmation step.



# Make a Roblox effect

`ROOT` = `<base directory>/../..` (`${CLAUDE_PLUGIN_ROOT}`); quote it. Read `ROOT/START.md` (one page) and use
whatever in it helps. The design is yours: build the whole scene in code if it tells the moment better (characters,
props, ground, shapes and textures you draw), drive it from one effect clock, judge the frames by eye and keep
reworking until it looks great.

If the user is around, ask what you need in one message, show them frames along the way and ask what they think
(`vfx-feedback`). If they said "just do it", decide everything yourself.
