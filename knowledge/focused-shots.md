# Focused shots

Use `/shot` for a charge followed by a sustained, aimed discharge. For brief impacts, broad cones, floor attacks and open fireworks choose the appropriate action instead. Read the Hellwake note and watch its Studio example before choosing a silhouette. Use a player's palm by default. Add the claw only on request.

## Build a draft

From the package root choose a fresh work folder outside the vault. The first command reads the editable Hellwake JSON as data and produces a new source design. The default spread is 4 degrees. Use 0–10 for this family.

```powershell
python -I kit/forge.py shot --caster hand --accent 68cbff --spread 3 --out ../Palm
python -I kit/forge.py shot --caster summon --accent ff0719 --name CrimsonPact --out ../Claw
python -I kit/forge.py build ../Palm/source.json --out ../PalmBuild --profile high --strict --movie
python -I kit/forge.py optimise ../Palm/source.json --out ../Costs
```

The example has 4.65 seconds of animation. Aim at 0.93 s, compress at 1.595, fire at 1.68, contact 21 studs downrange at 2.02 and cut off at 2.96. The pose and art share these times. Retiming requires changing both. Keep the white centre, coloured particles and dark outline distinct. Make the jet read as a single action by aligning elongated particles with travel and restricting radial sparks to contact. Preserve isolated flecks along the wake. Remove overlapping bright layers before thinning the silhouette.

## Test the model

Import the folder under ReplicatedStorage. Call from a LocalScript after the character loads.

```lua
local pack = game.ReplicatedStorage:WaitForChild("FocusedShot")
local player = game.Players.LocalPlayer
local actor = player.Character or player.CharacterAdded:Wait()
local missing = require(pack.Ability).warm({editable=true})
assert(#missing == 0, "Check template permissions")
local handle, err = require(pack.Cast).play(actor, {strict=true})
assert(handle, err)
```

Use the chosen model name. The wrapper tracks the live hand during charge and locks the shot at release. The summon uses a separate world pose with a raycast floor mark. Pass a finite nonzero world direction for custom aim, pose=false for external animation or stance=true for a stationary pose. Cancel with handle.stop(). Keep game damage, wall hits and networking separate.

Check an omitted options table, cancellation during charge, recast, respawn, aim, recoil, floor edges, the grip from multiple angles and the final clear. Verify that the camera stays free. Check one full and three and six overlapping casts with reduced secondary effects. Record the actual device. Static profile estimates cannot confirm frame rate. Blender uses authored guide paths and approximate particles. Test the live rig in Studio.
