# KyronixStudiosVFX

__**VAULT IS LOCATED IN THIS SERVER!!!! (https://discord.gg/d7NnbrxTHP)**__

Build Roblox effects, cutscenes and R6/R15 animations from prompts, images and video. Use Blender for previews and Roblox Studio for in-game checks.

**The VFX Vault is separate.** This checkout includes the skill, tools and reference metadata. The private vault, original models, movies, REAPER sessions and optional gallery screenshots stay outside Git.

## Quick start

Place the folder in ~/.codex/skills/kyronixstudiosvfx or open it as a project. From its root, use Python 3.11 or newer in a virtual environment.

~~~sh
python -m pip install -r requirements.txt
python -I kit/forge.py doctor --standalone
python -I kit/forge.py status
~~~

Try these commands without a vault, Blender or Studio. Choose fresh output paths.

~~~sh
python -I kit/forge.py create --text "An ice nova with a sharp circular impact" --draft --out ../IceDraft
python -I kit/forge.py build ../IceDraft/source.json --offline --no-blender --out ../IceKit
python -I kit/forge.py animation slam --style berserker --rig both --out ../Slam
~~~

The offline build produces a local module kit. Install Blender for editable scenes and renders, FFmpeg for the full video workflow and Roblox Studio for playback. Review generated scripts and asset permissions before use.

## Connect a vault

Keep **VFX Vault** on your Desktop, outside the project. Open its **VFX** folder in Obsidian if desired. For another location set **VFX_VAULT** to the vault folder. Run **python -I kit/forge.py doctor** to check the pair. Full library search, /shot drafts and the six cinematic recipes read the matching vault assets.

## Cutscenes and animation

> /cutscene /both Turn Hellwake into a dark ultimate. Follow the demon hand into the blast and hold on the broken halo.

> /animate /r15 Give the cast a deep crouch, a sharp release and heavy recoil.

Open **Cinematics** in the vault for the film, REAPER session and both rig exports. [Direct a scene](knowledge/cinematics.md) or start with **python -I kit/forge.py cinema --recipe ash-cathedral --out ../MyScene**. Regular effects leave the camera alone.

## Offline previews

Use the script-free library exports. [Preview selected layers](kit/PreviewSelection.luau) in Studio Edit mode. Run `doctor` to check the five offline references and 183 linked models.

## Try a request

Ask Codex to use $kyronixstudiosvfx with your brief.

> /shot A demon hand rises in front of the player and fires a tight crimson beam with a white core and sharp black edges. Keep the camera still.

> /weapon Rain twelve obsidian blades in three waves. Mark each landing before impact.

| Shortcut | Use it for |
| --- | --- |
| `/shot` | Focused player or summoned hand blasts |
| `/particles` | Particle motion and layering from footage |
| `/weapon` | Summoned weapons, volleys and orbiting props |
| `/study` or `/replicate` | Break down a clip or build from it |
| `/compare`, `/fix`, `/optimise` | Check timing, refine a phase or compare device costs |

These are prompt shortcuts. Add them after the skill name if your chat app intercepts them.

## Choose a profile

Use **high** for detailed builds, **desktop** for everyday play, **mobile** or **low_mobile** for lighter effects and **cinematic** for showcase renders. Profile controls cost. Use `build --fit` to trim repeated decorations in a separate build. Describe scale and style separately.

[More prompts](PROMPTS.md) · [Vault and setup](knowledge/vault.md) · [Studio testing](knowledge/studio.md) · [Credits and licensing](CREDITS.md)
