# Roblox handoff

Import the generated .rbxmx folder under ReplicatedStorage. This is a local ModuleScript kit. It has no auto-running script. The Modules directory is the equivalent source for file-based projects. Use either. The standalone .luau beside the model returns only the data. It is separate from the Ability module. The command-bar exporter in kit/scripts is for small previews.

## Geometry

For game builds import the named, separated objects from Meshes.glb, or Meshes.fbx if exported. Keep them under Templates inside the effect folder, with one MeshPart per manifest name. Check axes, no automatic merging, double-sided surfaces, smooth shading and scale in Studio. Set the loose templates anchored, non-colliding and outside Workspace. The catalogue is a set of individual parts stacked at their origin by design. Playback applies size and local pivot corrections.

For a local test, `ability.warm({editable=true})` requests reconstruction from embedded vertices. This depends on experience permissions and client memory. Successful warmup caches the templates. If any are missing, prefer importing those named meshes. A rough proxy fallback helps blocking only. Never ship the proxy version. No automatic uploads. Pass approved uploaded masks by material name to play, e.g. `masks={silk=yourSilkURI,mist=yourMistURI}`. Beams and particles use their own reviewed textures. Native Neon, texture, particle and light settings approximate Blender's materials. Bake scrolling detail to flipbooks or split layers where needed.

## Local example

```lua
local kit = game.ReplicatedStorage:WaitForChild("LotusCast")
local ability = require(kit.Ability)
local missing = ability.warm({editable=true})
if #missing>0 then warn(table.concat(missing,", ")) return end
local character = game.Players.LocalPlayer.Character
local root = character and character:FindFirstChild("HumanoidRootPart")
if not root then return end
local hitPosition = root.Position + root.CFrame.LookVector*36 - Vector3.new(0,3,0)
local options = {
    anchors={Caster=root, Aura=root}, exclude={character},
    rank=2, maxCasts=4, strict=true, screen=false, camera=false
}
local handle, reason = ability.play(CFrame.new(hitPosition),options)
if not handle then warn(reason) end
-- For cancellation call handle.stop(). A completed play cleans itself up.
```

Assign attachments or bones by name to suit R6, R15 and custom rigs. Pass a part or attachment as origin with follow=true for a persistent moving cast. For animation sync use `local connection=ability.bind(track,"Cast",root,options)` and disconnect it on unequip. Pass startAt for phase offsets. A cast marker should start the wind-up. For an impact-only event start near spec.hit. Ground raycasts exclude supplied characters and follow moving bases. Terrain and slopes require an actual game check. Resolve authoritative hits on the server. Only send confirmed effect cues to clients.

Control quality with rank 0 to 4, cull distance, simultaneous maxCasts, reduced, screen and camera. The latter two are off by default. camera=true adds a small local kick and FOV pulse. Prefer a function taking strength, seconds, dt for a shared custom camera. Never take over another camera controller. Freeze with freezeAt for capture. Mesh keys freeze deterministically. Engine particles, trails, animated textures and external anchors can differ. Call stop after a frozen review.

## Acceptance

Run `require(kit.Benchmark)(CFrame.new(hitPosition),3)` on an isolated client after warmup. Compare baseline and stress frames on target devices, including one low-end device. Audit estimates are counts, not FPS. Inspect bright and dark settings, close and distant overlap, ground alignment, occlusion, held weapon motion, latency, streaming and visibility. Check cancellation during charge, travel, impact, respawn and rapid re-casts. Confirm active returns to zero and pool growth stabilizes. Use ability.clear() only when finished with the entire effect, as it stops all plays and releases cached meshes. Log the device and evidence for every claim. A successful Blender render cannot confirm the Studio result.
