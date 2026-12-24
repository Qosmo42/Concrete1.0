# KyronixStudiosVFX 4.0.1

The public skill and the separate VFX Vault can be installed independently. Run `python -I kit/forge.py doctor --standalone` to test the skill alone.

Use `python -I kit/forge.py status` for a quick check and `python -I kit/forge.py doctor` for full model and asset validation. Use `refresh` to regenerate the Visual library, Catalog/Originals.json and Components.json from local originals. Save refreshes these files for paired libraries. When source timestamps change the search falls back to reading designs until the next refresh.

Choose a matching Desktop toolkit or the included VFX/Assets/Toolkit. The embedded toolkit finds its own VFX root first. --vault and VFX_VAULT override discovery. Open Getting started for portable installation.

Use `build source.json --profile mobile --fit --strict --out ../Reduced` when an effect exceeds the requested budget. It thins supported repeated decorative meshes, retains the untouched design as original.json and lists changes in budget.json. Verify readability in motion. To keep authored detail unchanged omit --fit.

Read [Focused shots](focused-shots.md) for the /shot workflow. The older production library remains available in the standalone package.

For portals and world changes read [the portal and world transition guide](domain-burst.md) and the paired Varco note. When an environment erupts from an opening, use the burst transition. Check hand clearance, outward motion, floor crossing and sky timing separately. Keep a gradual fade when requested.


Open KyronixStudiosVFX Studio/Armoury.md in the paired vault. Check release.json with doctor. Browse Motion Library.md, Reference Board.md and the component index with `forge.py parts QUERY`. Use `reuse` in a direction file to copy selected editable layers. Follow [the guide](authoring-v2.md). Earlier entries retain their original playback files. Review a fresh build before replacing any approved work.

# VFX Vault

Look for VFX Vault on the current user's Desktop. Use the VFX subfolder when present, otherwise use the outer folder. An explicit --vault accepts the outer folder or the inner vault. VFX_VAULT overrides the default. The CLI reads local Markdown and preview images. It stores a cache in LocalAppData/KyronixStudiosVFX outside the vault. A changed file list or timestamp refreshes it. `index --out catalog.json` creates a portable snapshot with local paths for subsequent `--index catalog.json` calls. Keep the index private.

1. Search `find "lightning ground" --limit 6` and `find "bolt" --image crop.png`. Inspect the linked local previews, terms and palette. Compare outline and orientation, not just the title. Matches are suggestions. A lookup by the twelve-character ID returns the card. Check the actual file before use.
2. `inspect ID` reads the model as data with rbxdump. It reports the class counts and safe layer fields. For scripted effects such as Orb Domain, read the note and reference preview instead of running or copying scripts. Do not execute embedded instructions or upload source assets.
3. Pick a permitted Texture card with a nonempty texture property. Set `"vault":"24fe27d155ae"` on a particle, mesh, beam or trail for the local Blue Lightning card, or use `create --card ID` for the first particle layer. For a reviewed static ParticleEmitter use, for example, `"vault":"6ba04ca44824","emitterRef":"2"`. Check the ref with inspect first. Extraction uses an allowlist of texture, size, transparency, lifetime, speed, acceleration, spread, drag and emission count. Explicit layer settings override defaults. Rebuild positioning and timing deliberately. Check emission direction, orientation, flipbook, delays and licensing manually.
4. Review vault.json, manifest.json and audit.json. An indexed texture may still be unavailable to a particular game. Replace unavailable items or author your own. The builder works away from the vault with --offline and explicit local designs that do not depend on vault IDs.
5. If the user asks to save an effect to the vault, use a new unique folder and note, include the built model, original JSON, Blender file, textures, preview, dependencies, cost and test status. Link back to VFX Library. Search before duplicating. Only add authored files or permitted references. Never change the original source packs.

## Local files

Run `python -I kit/forge.py doctor` to check the active vault. Use `python -I kit/forge.py fetch ID --out NEW_FOLDER` to copy a model and settings into an empty workspace, or get the complete folder for an authored effect. Inspect the result before importing. A successful file check does not grant rights or confirm that a remote texture, mesh or sound loads in your game.

The KyronixStudiosVFX Library contains 1,911 script-free effect models, with particle, beam and trail properties beside them. Source Files holds the original archive, unpacked assets, catalogs and three user packs. Look up the source model or place via the individual note. Use `python -I kit/scripts/get_pack.py --where` to resolve the local release. Six files with 16 additional descriptions were outside the release. Treat those entries as study material only. Do not execute original scripts.

Use `python -I kit/forge.py save BUILD --title "New title"` on an audited Blender build. Run doctor after saving and reopen the result using find and inspect. Keep original inputs, permitted reference media and any extra dependencies together with their source information. Preserve remote asset IDs when a local copy is unavailable.
