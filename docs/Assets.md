# Asset notes

The MIT license in `LICENSE` covers the mesh generators, motion curves, rig, materials, effects, synthesis code and documentation. It also applies to the generated GLB and Blender exports, synthesized audio and preview renders to the extent of the author’s rights. Include the copyright and permission notice when redistributing the software or a substantial part of it.

## Texture artwork

The kit uses 17 original color textures made for Kestrel with image generation tools. The images were color graded and resized for real-time use. The dummy scarf combines the scarlet textile with a procedural weave. The 16 character normal maps derive from height gradients in the corresponding surfaces. The court uses a separate stone image and procedural wear. These files carry the same permission to the extent of the author’s rights.

| Material | Where it appears |
| --- | --- |
| `porcelain` | Ivory mannequin shells |
| `braid` | Carbon joints and flexible grips |
| `scarlet` | Mannequin scarf and streamers |
| `lacquer` | Blued steel and iron fittings |
| `frost` | Weathered metal for the weapon shells |
| `iron` | Darkened steel fittings |
| `pauldron` | Optional engraved trim for custom armor |
| `steel` | Hardware, weapon faces and polished edges |
| `gilt` | Brass pivots, edging and guards |
| `hide` | Leather straps, knee guards and bracers |
| `scale` | Mail beneath the plates |
| `silk` | Brocade scarf and fabric panels |
| `kestrel` | Centered falcon relief on the shaped breastplate |
| `brass` | Mask, feathered shoulder guard and ridged bronze trim |
| `mantle` | Russet calfskin for the fitted jacket, bracers and boots |
| `canvas` | Hood, dark trousers, linen arm wraps and split tabard |
| `stone` | Courtyard flagstones |

Replace the JPEG files in `source/textures` or supply your own URL resolver to `loadTextures`. Color maps are sRGB. Normals use linear data with positive Y. Repeating UVs extend outside the unit square. Without a texture bank the runtime falls back to material and vertex colors. The GLBs and Blender libraries embed their own maps.

## Dependencies and production media

The offline viewer embeds Three.js under its [MIT license](Three-LICENSE.txt). The module imports Three.js as a peer. The GLB exporter uses the MikkTSpace implementation distributed with Three.js to calculate tangents.

The runtime constructs each performance from authored curves, inverse kinematics and cloth simulation. The build synthesizes the viewer’s sound from code. All required assets ship with the source. The build and viewer can run offline once the dependencies are installed.
