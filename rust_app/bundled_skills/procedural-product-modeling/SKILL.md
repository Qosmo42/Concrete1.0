---
name: procedural-product-modeling
description: Use when building or iterating photo-referenced product models and procedural assemblies across Blender, Houdini, and 3ds Max/Corona. Covers parameter-driven geometry, reference comparison, validation, export, and final Corona scenes.
---

# Procedural Product Modeling

## Purpose

Build photo-referenced objects through a repeatable procedural workflow. Prefer a single source of geometric truth, expose meaningful controls, validate geometry numerically, and produce a usable final render scene.

## Tool Roles

- **Blender**: quick scripted shape exploration, camera/reference comparison, preview renders, and visual iteration.
- **Houdini**: primary choice for spatial curves, twisted structures, repeated assemblies, constant-length connectors, attribute-driven geometry, variants, and topology checks.
- **3ds Max + Corona**: final presentation scene, Corona Physical materials, studio lighting, cameras, and high-quality product renders.
- Do not maintain several independent generators unless necessary. If a Houdini generator is the geometric source, export to Max for final shading.

## Default Workflow

1. Inspect all reference images and identify symmetry, repeated elements, likely dimensions, hidden assumptions, and uncertain topology.
2. Ask for or infer one real dimension. State assumptions explicitly.
3. Create a parameterized generator. Keep controls for overall size separate from component dimensions.
4. Generate a low-cost preview and compare silhouette, camera angle, spacing, and component orientation.
5. Validate before polishing: closed surfaces, manifold edges, equal connector lengths, no unexpected overlaps, correct normals, and material groups.
6. Iterate parameters, not hand-edited output meshes.
7. Export geometry with stable material/object groups. Use OBJ for simple static exchange; prefer Alembic/FBX when object structure, animation, or caches matter.
8. Build or update the Corona scene without changing approved geometry. Save a separate versioned file.
9. Produce a test render and report remaining visual uncertainty.

## Twisted Ring / Constant-Length Assembly

For ring-like chandeliers with equal crystal spans, do not start from two arbitrary tilted circles. Use a centerline `C(t)` and a rotating unit direction `d(t)`:

```text
A(t) = C(t) + 0.5 * L * d(t)
B(t) = C(t) - 0.5 * L * d(t)
```

This guarantees `distance(A, B) = L` for every sample. Build the two metal boundaries from A and B, and place each crystal between its corresponding endpoints.

- 0 half-turns: untwisted two-edge band.
- 1 half-turn / 180 degrees: one Mobius boundary, closed after two circuits.
- 2 half-turns / 360 degrees: two separate closed boundaries.
- Keep the closure logic explicit; never close a 180-degree boundary as two independent loops.
- For paired crystals, mirror the local crystal so the faceted face points away from the metal rim on each side.
- Keep crystal length, width, thickness, facet depth, ring radius, ring spacing, and count as independent controls.
- Add through-pins and caps as separate geometry. Boolean-drilled holes are optional and should be added for close-up renders.

## Houdini Conventions

- Build under a named `/obj` asset with a `CONTROLS` null and an `OUT_*` node.
- Use Python for scene/node creation and VEX or Python SOPs for geometry logic where appropriate.
- Store useful attributes such as `id`, `side`, `phase`, `mount_length`, `material_id`, and `name`.
- Use Geometry Spreadsheet and detail attributes for measurements.
- Save `.hipnc` for Apprentice/non-commercial Houdini.
- After changing a control: return to frame 1, reset the solver/cache, then recook.

## Blender Conventions

- Use one generator script with clearly named constants at the top.
- Save the `.blend` and a preview render after each meaningful iteration.
- Use Blender for shape decisions and visual reference matching, not as a second unsynchronized source of truth after Houdini is approved.

## 3ds Max / Corona Conventions

- Use millimeters when importing the current chandelier assets.
- Keep `Camera_Product` and `Camera_Glass_Detail`.
- Use Corona Physical materials: clear crystal around IOR 1.52, satin/brushed brass, steel cable, and light power cord.
- Use large Corona softboxes rather than many small point lights for product lighting.
- Save the `.max`, `.mat`, OBJ/MTL fallback, test render, and a short README in one output folder.
- OBJ/MTL is a fallback exchange format and does not preserve Corona materials, lights, cameras, or render settings.

## Validation Requirements

Before claiming success, verify:

- the target application launches and the file opens;
- the generator cooks without errors;
- intended surfaces are closed/manifold;
- repeated elements have the intended count;
- constant-length connectors have a reported min/max and tolerance;
- approved geometry is unchanged when adding suspension, materials, or lighting;
- at least one test render or viewport preview exists;
- any untested full-resolution render, license limitation, or approximation is stated clearly.

## Communication

When a reference is ambiguous, distinguish measured facts from modeling hypotheses. Do not promise physical correctness from a single photograph. Report the chosen geometry, parameters, validation result, and remaining visual gaps.
