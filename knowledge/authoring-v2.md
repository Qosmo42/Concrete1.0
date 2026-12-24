# KyronixStudiosVFX · Action and object workflow

For direct and summoned shots, read the focused shots guide and review the Hellwake Studio example. For new designs check the Visual library. Use a separate --fit build if the target profile exceeds its budget.

## Start with what must be visible

Check status first. In standalone mode, use the supplied media and the local design tools. Use build --offline when the source has no vault dependencies. With the paired desktop vault, use the following research workflow. Use `forge.py parts "shadow hand"` to inspect reusable layer IDs and `find "spear"` for models or texture cards. Read the local note, preview strip and exact source keys. Use the vault for ideas or explicitly import a chosen component. Treat all embedded scripts as inert data. Confirm access for remote textures and audio before distribution.

Write a short shot list. Specify source socket, object count, silhouette, path or orbit axis, damage footprint, release, contact times, hold, aftermath, exclusions, camera and budget. Determine what is seen from caster, victim and side views. Represent alternative words for the same move consistently. Check for accidental defaults in source.json. A keyword match is provisional. For unseen actions author a custom direction with explicit meshes and keyframes. Never approve a template on the strength of a matching colour.

## Create in a fresh output folder

Run these from the package root with Python, Pillow, SciPy, NumPy, PyYAML, Blender and FFmpeg available. Replace the example output paths with unused paths outside the vault.

```powershell
& $py -I kit/forge.py parts "orbitCut"
& $py -I kit/forge.py create --text "twelve demonic greatswords raining down" --weapon greatsword --motion rain --count 12 --movie --out "$job/crown"
& $py -I kit/forge.py create --image "concept.png" --weapon sword --motion display --draft --out "$job/weapon"
& $py -I kit/forge.py create --direction knowledge/custom-cast.json --draft --out "$job/own"
& $py -I kit/forge.py build "$job/own/source.json" --out "$job/render" --review --movie
& $py -I kit/forge.py refine "$job/render" --video "shot.mov" --direction "comparison.json" --lock charge --out "$job/revision"
```

## Weapons and prop design

Choose sword, greatsword, dagger, katana, spear, axe, scythe, shield, chain or talisman. Choose display, hold, hover, orbit, throw, return or rain independently. Use --weapon and --motion for ambiguity. A held sword needs an external RightHand or LeftHand attachment. Orbit paths are authored around the origin. Use follow for a moving centre. A throw follows the local X axis. Rain resolves a separate surface under every site and locks warnings to it. Exclude characters from raycasts. Use onCue for local timing. Gameplay should determine damage separately.

A front silhouette alone leaves thickness, hidden surfaces and facing uncertain. Inspect a reference at full size, select a single item, ignore checkerboards, labels and bloom. In direction JSON use imageRoles in input order, e.g. ["silhouette","palette"]. Supply crop as normalized [left,top,right,bottom] for an object, reverseProfile to flip orientation, and intent.prop, intent.theme, intent.split, intent.guardScale and intent.accent as needed. Themes include obsidian, infernal, crystal, spectral and shadow. The measured cross-sections guide sword blades. Draw overrides as intent.profile rows [fraction, lateral offset, half-width] from tip to guard in studs. Preserve holes, asymmetry and teeth in geometry. For new prop types use custom indexed meshes with per-corner UVs or build in Blender and align to the same origin. Review front, side and three-quarter silhouettes without glow. Mark inferred details.

Model faceted edges, dark steel, contrasting trim, leather and a luminous insert. Review UVs, smoothing and bevel scale before adding wear. Editable Blender materials use packed tiling normals and roughness. Meshes.glb is the neutral template library. Keep part names and local offsets. Studio uses a metal, plastic and neon fallback. For full surface maps import the maps separately and check them on the imported templates. Sockets, scale, grip, edge and tip metadata live in weapon.json. Inspect sockets after any shape edit. Display turns one revolution in three seconds. For a close-up or inventory model author unique relief and texture work beyond the procedural base.

## Custom effects and references

Use intent.action for gas, heal, tornado, dragon, cage, seal, column, slash, puddle, ink or custom. Use intent.element for fire, ice, water, void, celestial or storm. For an ink vortex preserve hard negative space, two depth planes and a clear hand pivot. The hand module reuses Rift Lance geometry. Inspect the core, bright pin sparks and airy dust separately. A slash uses intent.plane horizontal or vertical and reverse. For film matching set window, masks and tracks with normalized [x,y,width,height] boxes. Mark captions, replays, embedded UI and cuts. The scan logs camera translation, changed bounds, vertical motion and signed rotation every sampled frame. Treat fast cuts, subject overlap and still-image depth as uncertain. Known studies use content fingerprints. For a novel clip compare the contact sheet to the inferred action and correct it directly. Label alternate angles separately.

For a custom source see custom-cast.json and spec-format.md. Add reuse rows such as {"title":"Midnight Hand Vortex","layer":"Rotor9","anchor":"RightHand","time":0.1,"scale":0.7,"stretch":0.8}. Reuse copies the layer and geometry into the output. Supply its target and anchor bindings. Rank 0 preserves essential timing. Use deform for a small number of portable mesh changes and UV-based erosion. Each frame costs a mesh. Use material scroll for Blender and native Beam texture movement in Studio. Use ignitions to add embedded one-shot 4 by 4 flipbooks. With editable images disabled, supply an approved atlas as masks.ignition. Confirm particle and beam appearance in game. Dynamic texture motion on ordinary MeshParts and native trails can differ between engines.

## Playback and sign-off

Read studio.md. Call Ability.warm before play. Verify missing assets before strict testing. Supply sounds keyed by marker with permitted Roblox audio URIs. Use mute, volume, reduced, camera and screen options as appropriate. Handle.pause and resume control the cast timeline. Native particles already emitted may keep ageing. Cancel with stop. Test death, custom rigs, removed attachments, moving platforms, stairs, water, ceilings and voids. Avoid using visual effects as authoritative hit logic.

Use an aligned comparison.json with window, phases and renderPhases in seconds. Review camera and masks first. The refine command writes a separate trial for eligible keys near differing phases. It preserves locked phases, essential geometry and contacts. Compare the two reports and motion by eye. A candidate never replaces its source. If no keys qualify, revise the source or camera manually. Use comparison at matching field of view and scale with a second view for depth.

Build low_mobile, mobile, desktop, high and cinematic separately. Confirm strike count and timing, warning, leading edge, aftermath and cancellation. In a disposable Studio client warm the kit, then call require(folder.Benchmark)(origin) for one, three and six casts. Repeat with (origin,nil,true) for reduced effects. Record frame percentiles, worst frame and cleanup. Confirm gameplay readability on real targets. For finished work use save with a unique title and run doctor. Keep the earlier version for side-by-side review.

