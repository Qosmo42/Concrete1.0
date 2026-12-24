# Editable source v2

Source is plain JSON. Use `forge.py design ice --out draft.json` or `create --draft` for a full example. This small example works from scratch.

```json
{
 "version":2,"name":"Crescent","seed":7,"duration":1.2,"hit":0.46,
 "markers":{"Cast":0,"Impact":0.46,"End":1.2},
 "meshes":{"edge":{"shape":"ribbon","turns":0.46,"steps":96,"width":0.18,"lift":0.14}},
 "layers":[{"id":"Strike","kind":"mesh","mesh":"edge","color":"ffd387","power":3,"rank":0,
 "ease":"out","material":"frost","scroll":1.4,"anchor":"Origin",
 "keys":[[0,[0,3,0],[62,-120,0],[0.2,0.2,0.2],0],
 [0.46,[0,3,-3],[65,23,0],[5,4,5],1],
 [1.2,[0,4,-6],[72,80,0],[7,5,7],0]]}]
}
```

Each key contains seconds, XYZ position in studs, XYZ degrees, positive XYZ scale and opacity. Local Y is up, forward is negative Z. Rotations are unwrapped and can exceed 360. Interpolation is linear, smooth or out. Use intermediate keys to shape ballistic motion, acceleration, breathing, a held pose and counter-motion. Names start with a letter and use safe ASCII letters, digits or underscore. Colors are six hex digits. Lower rank means higher priority. Layer IDs must be unique. Device ranks 0 to 4 run from low mobile to cinematic.

- Mesh options include disc with polar UV, band, wave, ring, flame, helix, ribbon, orb, dome, pillar, blade, shard, stone, petal, leaf, wing, sweep, bolt, root, field, sigil and loft. See `kit/production/geometry.py` for exact arguments. Sweep accepts arbitrary XYZ path and radii arrays. Loft takes sections of equal length. Mesh accepts explicit vertices, zero-based triangles and three UV pairs per triangle. Use a custom mesh and motion path for a new object, creature silhouette or weapon.
- Mesh material can be flat, fire, frost, mist, silk or rim. Power is Blender emission intensity. Scroll drives Blender UVs. Specify a permitted texture URI for Roblox. Use endpoint, target, curve, width, tip and scroll for a beam. A trail uses two points on a moving object with lifetime. Particles use count, speed, drag, lifetime, width, spread, acceleration, optional grid and texture or reviewed vault IDs. Light uses range. Screen is an optional camera pulse. Two keys define the visible interval for native layers. Timing and appearance of native particles are engine-dependent.
- Origin uses cast space. Ground follows a raycast at the cast root. Other anchors are named in the caller's anchors table. Aura falls back to Caster then cast space. Use named attachments for moving hands, weapons, upper torso, targets or custom bones. For preview paths add `anchorKeys` keyed by anchor, with the same key shape. The preview uses position and rotation. Give each path a distinct name, provide supplied world anchors at runtime and split weapon release into an independent world-space layer.
- `kit/production/direction.py` controls text and reference interpretation. `design.py` owns the base choreography. `spectacle.py` owns the arena pass. `grand.py` adds the mythic choreography. Extend any one independently. Emit separate low-cost variants. Test each with `audit source.json --casts 4`. A warning is a review item. `--strict` on build blocks flagged versions.
