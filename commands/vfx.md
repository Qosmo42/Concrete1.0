---
description: 'Make or find a Roblox VFX effect with KyronixStudiosVFX (e.g. /vfx a frost nova that bursts from the ground)'
argument-hint: [what you want, e.g. "a purple ground slam" | find (description) | replicate (reference path or description)]
---

## Active KyronixStudiosVFX production workflow

For portals and world changes read [the portal and world transition guide](../knowledge/domain-burst.md) and the paired Varco note. When an environment erupts from an opening, use the burst transition. Check hand clearance, outward motion, floor crossing and sky timing separately. Keep a gradual fade when requested.


For /study, /replicate, /exact, /inspired, /particles, /weapon, /compare, /fix and /optimise follow [the reference guide](../knowledge/replication.md). For video matching, keep the camera under player control and review the full environment, including behind and below the player.


For creation, improvement, reference matching or vault lookup read the package root SKILL.md first and use kit/forge.py. It takes video, images or text, reads the local Obsidian VFX Vault, builds in Blender and exports a client ModuleScript kit. Choose standard, arena or mythic from the reference and brief. The legacy text below is for optional native sketches and library tools only. Production uses the current root instructions in place of any legacy routing or replica confirmation step.



Use the `vfx` skill (KyronixStudiosVFX plugin) for: $ARGUMENTS

If it starts with "find", run `vfx-find` (`kit/scripts/compose.py`, read-only references) and report the
candidates. If it starts with "replicate", or asks to copy / match / replicate a given reference effect, run
`vfx-replicate` (experimental; its first step is a cost warning). Otherwise run `vfx-make` (START.md: a thin, optional kit; the
design is yours).
